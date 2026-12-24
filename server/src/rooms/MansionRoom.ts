import { Room, ServerError, matchMaker, type Client } from "colyseus";
import { MansionState, MonsterState, PlayerState, RitualState, ZoneState } from "../state.ts";
import { loadScenario, spawnPoint, zoneAt, type Scenario } from "../game/scenario.ts";
import { HiddenState } from "../game/hiddenState.ts";
import { generateRoomCode } from "../game/roomCode.ts";
import { buildColliders, parseMove, stepPosition, type MoveIntent } from "../game/movement.ts";
import type { Rect } from "../game/scenarioGeometry.ts";
import { buildMapPayload, type MapPayload } from "../game/mapPayload.ts";
import { buildSearchSpots, nearestSpot, SearchTracker, type SearchSpot } from "../game/search.ts";
import { buildLockedDoors, nearestLockedDoor, type LockedDoor } from "../game/doors.ts";
import { canReach, parseGive } from "../game/give.ts";
import { Candle, type CandleHit } from "../game/candle.ts";
import { ScareDirector, type ScareEvent } from "../game/scares.ts";
import { Monster, MONSTER_ORDERS, type MonsterOrder, type Prey } from "../game/monster.ts";
import { Narrator } from "../game/narrator.ts";
import { Ritual, type RitualEvent } from "../game/ritual.ts";
import { firstFreeCharacter, parseCharacterId } from "../game/characters.ts";
import { cleanPlayerName } from "../game/playerName.ts";
import { Doorkeeper, KICKED_CODE } from "../game/doorkeeper.ts";
import { describeHouse, isListed, type ListingFacts } from "../game/listing.ts";
import { Chronicle, type GameSummary } from "../game/chronicle.ts";
import { loadStory, MAX_PLAYERS, StoryProgress, type Story, type StoryWorld } from "../game/story.ts";

const MAX_LOG_LINES = 30;
const CODE_ATTEMPTS = 10;
// Long enough to unlock the phone, answer a message or reload the page.
const RECONNECT_SECONDS = 120;
// 20 Hz: smooth enough for walking (clients interpolate) and cheap for 10 players.
const SIMULATION_MS = 50;

type Role = "tv" | "player";

interface JoinOptions {
  role?: Role;
  name?: unknown;
  /** Phone: it picked this room from the open list instead of typing its code. */
  fromList?: unknown;
  /** Phone: its own random id, so the TV can keep it out (game/doorkeeper.ts). */
  device?: unknown;
}

/** Private payload sent only to one phone. */
export interface PrivateUpdate {
  /** `texto`: what the item says when read (diary, letter). */
  inventario: readonly { nombre: string; texto?: string }[];
  // Furniture being searched right now, so a reloaded phone can keep showing it.
  registrando?: string;
  /** True only for whoever steers the monster: that phone switches to its first-person view. */
  monstruo?: boolean;
  /** Ritual symbols only this phone has. */
  simbolos: readonly string[];
  aviso?: string;
}

/**
 * One game session. The TV creates it and narrates; phones join by code, or from the list if the TV opened it.
 * Server is authoritative: phones only send movement INTENT ("mover"); the
 * server simulates positions and collisions, so a tampered phone can't teleport.
 */
export class MansionRoom extends Room<{ state: MansionState }> {
  // 10 players + 1 TV.
  maxClients = MAX_PLAYERS + 1;
  // Flood guard: a phone sends "mover" ~15/s while the stick moves, plus the odd action. Far above that
  // on purpose: after a Wi-Fi stall, seconds of messages arrive at once, and going over DISCONNECTS the player.
  maxMessagesPerSecond = 150;

  private scenario!: Scenario;
  private hidden!: HiddenState;
  /** Shared with the monster: during a game change it in place, never replace it. */
  private colliders!: Rect[];
  private lockedDoors!: LockedDoor[];
  private spots!: SearchSpot[];
  private map!: MapPayload;
  private searches!: SearchTracker;
  /** Who did what this game; secret until the end (see game/chronicle.ts). */
  private chronicle!: Chronicle;
  /** Final reveal of the last game, kept so a reloaded TV/phone still gets it. */
  private summary: GameSummary | null = null;
  // Created when the TV starts the game, so the "first scare" delay counts from the real start.
  private scares: ScareDirector | null = null;
  private monster!: Monster;
  private story!: Story;
  private progress!: StoryProgress;
  private candle!: Candle;
  private ritual!: Ritual;
  private readonly storyWorld: StoryWorld = {
    visited: (zoneId) => this.state.zones.get(zoneId)?.explored ?? false,
    carried: (zoneId) => this.carriedItems(zoneId),
    ritualComplete: () => this.ritual.complete,
  };
  private readonly narrator = new Narrator();
  // Latest stick input per player. Server-only: intent is not state anyone else needs.
  private readonly intents = new Map<string, MoveIntent>();
  private tvSessionId: string | null = null;
  /** False while the TV is reconnecting: it keeps its seat, but nobody can start the game. */
  private tvConnected = false;
  private readonly doorkeeper = new Doorkeeper();
  /** Seats kept for phones that dropped, by sessionId: putting one out must also give up its seat. */
  private readonly keptSeats = new Map<string, ReturnType<MansionRoom["allowReconnection"]>>();
  /** Last listing published, to publish only real changes. */
  private listingKey = "";

  /** @param options.open from the TV. Anything but `true` = code only, so nothing gets listed by accident. */
  async onCreate(options: { open?: unknown } = {}): Promise<void> {
    // Hidden until the TV is really inside (updateListing).
    this.setPrivate(true);
    this.roomId = await this.uniqueRoomCode();
    this.scenario = loadScenario();
    this.story = loadStory(this.scenario);
    this.spots = buildSearchSpots(this.scenario);
    this.searches = new SearchTracker(this.clock);
    this.setState(this.buildInitialState());
    this.state.open = options.open === true;
    this.prepareGame();
    this.map = buildMapPayload(this.scenario, this.lockedDoors);

    this.onMessage("empezar", (client) => this.handleStart(client));
    this.onMessage("abierta", (client, open: unknown) => {
      if (client.sessionId !== this.tvSessionId || typeof open !== "boolean") return;
      this.state.open = open;
      this.updateListing();
    });
    this.onMessage("sacar", (client, sessionId: unknown) => this.handleKick(client, sessionId));
    this.onMessage("otraVez", (client) => this.handlePlayAgain(client));
    this.onMessage("mover", (client, message: unknown) => this.handleMove(client, message));
    this.onMessage("buscar", (client) => this.handleSearch(client));
    this.onMessage("abrir", (client) => this.handleOpenDoor(client));
    this.onMessage("dar", (client, message: unknown) => this.handleGive(client, message));
    this.onMessage("simbolo", (client, symbol: unknown) => {
      if (this.state.phase === "explorando") this.onRitual(this.ritual.touch(client.sessionId, symbol));
    });
    this.onMessage("monstruo", (client, order: unknown) => this.handleMonsterOrder(client, order));
    this.onMessage("soltarMonstruo", (client) => this.releaseMonster(client.sessionId));
    this.onMessage("personaje", (client, id: unknown) => this.handlePickCharacter(client, id));
    // "listo" = the client's handlers exist (first join, reload or reconnect). Sending
    // earlier could arrive before them and be dropped. TV and phones both get the map.
    this.onMessage("listo", (client) => {
      client.send("mapa", this.map);
      if (this.summary) client.send("resumen", this.summary);
      if (!this.state.players.has(client.sessionId)) return;
      this.sendPrivate(client);
      if (this.state.phase === "explorando") client.send("objetivo", this.progress.objective);
    });
    this.setSimulationInterval((deltaMs) => this.simulate(deltaMs / 1000), SIMULATION_MS);
  }

  onJoin(client: Client, options: JoinOptions = {}): void {
    if (options.role === "tv") this.joinTv(client);
    else this.joinPlayer(client, options);
    this.updateListing();
  }

  /**
   * Unplanned disconnect (screen locked, Wi-Fi blip, page reload). Keep the seat
   * and all data: phones drop constantly and losing the inventory ruins a game.
   */
  onDrop(client: Client): void {
    // Put out by the TV: no seat to keep. Colyseus calls onLeave next.
    if (client.sessionId !== this.tvSessionId && !this.state.players.has(client.sessionId)) return;
    // Otherwise the last stick input keeps the player walking into a wall while offline.
    this.intents.delete(client.sessionId);
    // A search needs you present for its whole duration; an offline phone can't keep watch.
    this.searches.cancel(client.sessionId);
    this.releaseMonster(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (player) {
      player.doing = "";
      player.connected = false;
      this.narrate(`${player.name} se desvanece entre las sombras…`);
    }
    if (client.sessionId === this.tvSessionId) this.tvConnected = false;
    this.updateListing();
    // Same sessionId comes back on reconnect, so tvSessionId / players map stay valid.
    this.keptSeats.set(client.sessionId, this.allowReconnection(client, RECONNECT_SECONDS));
  }

  onReconnect(client: Client): void {
    this.keptSeats.delete(client.sessionId);
    if (client.sessionId === this.tvSessionId) {
      this.tvConnected = true;
      this.updateListing();
    }
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    player.connected = true;
    this.narrate(`${player.name} reaparece.`);
    // Position lives in the public state, so it survives; private data is re-sent on "listo".
  }

  /** Final leave: consented exit or reconnection window expired. */
  onLeave(client: Client): void {
    this.keptSeats.delete(client.sessionId);
    if (client.sessionId === this.tvSessionId) {
      // Room keeps running so phones don't lose progress; a TV that comes back
      // late (after the window) joins again by code (client/src/tv/houseLink.ts).
      this.tvSessionId = null;
      this.tvConnected = false;
      this.updateListing();
      this.narrate("La pantalla principal se desconectó.");
      return;
    }
    this.removePlayer(client.sessionId);
  }

  /** Everything a player leaves behind. No-op if already gone (put out by the TV, then disconnected). */
  private removePlayer(sessionId: string): void {
    this.intents.delete(sessionId);
    this.searches.cancel(sessionId);
    this.releaseMonster(sessionId);
    this.doorkeeper.left(sessionId);
    const player = this.state.players.get(sessionId);
    if (!player) return;
    this.narrate(`${player.name} abandona la mansión.`);
    this.state.players.delete(sessionId);
    this.hidden.removePlayer(sessionId);
    this.updateListing();
  }

  // ---------- join ----------

  private joinTv(client: Client): void {
    // One narrator screen per room: the TV drives the game, two would conflict.
    if (this.tvSessionId) throw new Error("Ya hay una pantalla principal en esta sala.");
    this.tvSessionId = client.sessionId;
    this.tvConnected = true;
  }

  private joinPlayer(client: Client, options: JoinOptions): void {
    // First, and for the code too: whoever was put out should hear that, not "full" or "closed".
    if (!this.doorkeeper.mayEnter(options.device)) {
      throw new ServerError(KICKED_CODE, "Te sacaron de esta casa. Puedes entrar en otra.");
    }
    if (this.state.players.size >= MAX_PLAYERS) throw new Error("La sala está llena.");
    // The list on that phone may be a moment old: the game started or the TV closed the door meanwhile.
    if (options.fromList === true && !isListed(this.listingFacts())) throw new Error("Esa casa ya cerró sus puertas.");
    const name = cleanPlayerName(options.name, [...this.state.players.values()].map((p) => p.name));
    if (!name) throw new Error("Escribe un nombre con letras o números.");

    const player = new PlayerState();
    player.name = name;
    player.character = firstFreeCharacter(this.takenCharacters());
    const spawn = spawnPoint(this.scenario, this.state.players.size);
    this.placePlayer(player, spawn.x, spawn.z);
    player.facing = 0; // Facing the camera (south), like the prototype.
    player.sanity = 100;
    player.doing = "";
    player.connected = true;
    player.hasChosen = false;
    this.state.players.set(client.sessionId, player);
    this.hidden.addPlayer(client.sessionId);
    this.doorkeeper.entered(client.sessionId, options.device);

    // No private send here: it can arrive before the phone registers its handler
    // and get dropped. The phone asks with "listo" once it's listening.
    this.narrate(`${name} cruza la puerta de la mansión.`);
  }

  /** The TV puts a player out for good. Lobby only: mid-game they may carry items the story needs. */
  private handleKick(client: Client, sessionId: unknown): void {
    if (client.sessionId !== this.tvSessionId || this.state.phase !== "espera") return;
    if (typeof sessionId !== "string" || !this.state.players.has(sessionId)) return;
    this.doorkeeper.ban(sessionId);
    // Before closing: a phone that never answers the close would otherwise stay on the board.
    this.removePlayer(sessionId);
    const keptSeat = this.keptSeats.get(sessionId);
    if (keptSeat && "reject" in keptSeat) keptSeat.reject(false);
    const kicked = this.clients.getById(sessionId);
    // Said in a message too: Render's proxy swallows the close code, and the phone would only see a
    // dropped connection ~20 s later and keep trying to come back.
    kicked?.send("sacado");
    kicked?.leave(KICKED_CODE);
  }

  private takenCharacters(): Set<string> {
    return new Set([...this.state.players.values()].map((p) => p.character));
  }

  /** Lobby only: changing costume mid-game would confuse who is who on the TV. */
  private handlePickCharacter(client: Client, raw: unknown): void {
    const player = this.state.players.get(client.sessionId);
    const id = parseCharacterId(raw);
    if (!player || !id || this.state.phase !== "espera" || player.character === id) return;
    // Two phones tapping the same card at once: the second one is simply ignored.
    if (this.takenCharacters().has(id)) return;
    player.character = id;
  }

  // ---------- game flow ----------

  private handleStart(client: Client): void {
    // Only the TV organizes the game (automatic narrator, no player "director").
    if (client.sessionId !== this.tvSessionId) return;
    if (this.state.phase !== "espera") return; // Double tap.
    if (this.state.players.size === 0) return this.narrate("Aún no ha llegado nadie a la mansión.");
    this.state.phase = "explorando";
    this.scares = new ScareDirector(this.scenario.zonas);
    this.updateListing();
    this.announce(this.narrator.line("inicio"));
    this.sendObjective();
  }

  /** Back to the lobby with the same people and code: nobody has to scan anything again. */
  private handlePlayAgain(client: Client): void {
    if (client.sessionId !== this.tvSessionId || (this.state.phase !== "perdida" && this.state.phase !== "ganada")) return;
    this.prepareGame();
    this.updateListing();
    this.narrate("La casa vuelve a cerrar sus puertas.");
    this.sendPrivateToAll();
  }

  /** Everything that changes during a game, as new. Used for the first game and for each rematch. */
  private prepareGame(): void {
    this.progress = new StoryProgress(this.story);
    this.chronicle = new Chronicle();
    this.summary = null;
    this.candle = new Candle(this.story.vela);
    this.ritual = new Ritual(this.state.ritual, this.story.ritual);
    this.hidden = new HiddenState(this.scenario);
    this.lockedDoors = buildLockedDoors(this.scenario, this.story.cerraduras);
    this.colliders = [...buildColliders(this.scenario), ...this.lockedDoors.map((d) => d.hoja)];
    Object.assign(this.state.monster, { active: false, x: 0, z: 0, facing: 0, zone: "" });
    this.monster = new Monster(this.state.monster, this.scenario, this.colliders);
    this.scares = null;
    this.intents.clear();

    this.state.phase = "espera";
    this.state.candle = this.candle.height;
    this.state.candleFast = false;
    this.state.lockedDoors.clear();
    this.state.lockedDoors.push(...this.lockedDoors.map((d) => d.id));
    for (const [id, zone] of this.state.zones) zone.explored = id === this.scenario.inicio;
    [...this.state.players].forEach(([id, player], i) => {
      this.hidden.addPlayer(id);
      const spawn = spawnPoint(this.scenario, i);
      this.placePlayer(player, spawn.x, spawn.z);
      player.facing = 0;
    });
  }

  /** Everyone stops where they are until the TV starts over. */
  private endGame(result: "ganada" | "perdida"): void {
    this.state.phase = result;
    this.state.candleFast = false;
    this.intents.clear();
    if (this.monster.controller) this.releaseMonster(this.monster.controller);
    for (const [id, player] of this.state.players) {
      player.doing = "";
      this.searches.cancel(id);
    }
    if (result === "ganada") this.monster.leave();
    // Fresh and idle: takes the symbols off every phone.
    this.ritual = new Ritual(this.state.ritual, this.story.ritual);
    this.sendPrivateToAll();
    this.sendObjective("");
    this.announce(this.story[result === "ganada" ? "victoria" : "derrota"]);
    this.summary = this.chronicle.build(
      result,
      [...this.state.players].map(([id, p]) => ({ id, nombre: p.name, personaje: p.character })),
    );
    this.broadcast("resumen", this.summary);
  }

  /** Stores the latest stick input; it's applied on the next simulation tick, not here. */
  private handleMove(client: Client, message: unknown): void {
    const player = this.state.players.get(client.sessionId);
    const move = parseMove(message);
    if (!player || !move) return;
    // The traitor's own body stays put while they walk the monster.
    if (this.monster.controller === client.sessionId) return this.monster.steer({ dx: move.dx, dz: move.dz }, move.facing);
    this.intents.set(client.sessionId, { dx: move.dx, dz: move.dz });
    // Searching means standing still: any real stick push (not just turning) abandons it.
    if (Math.hypot(move.dx, move.dz) > 0.1 && this.searches.cancel(client.sessionId)) {
      player.doing = "";
      this.sendPrivate(client, "Dejas de registrar.");
    }
    // Facing is cosmetic (flashlight direction), so the phone's value is trusted as-is.
    if (move.facing !== undefined) player.facing = move.facing;
  }

  /**
   * Starts searching the closest furniture in reach. The TV narrates WHO searches WHAT;
   * the result goes only to that phone after SEARCH_SECONDS (core design rule).
   */
  private handleSearch(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    if (this.state.phase !== "explorando") return this.sendPrivate(client, "Ahora no se puede registrar.");
    if (this.monster.controller === client.sessionId) return; // The monster has no pockets.
    const spot = nearestSpot(this.spots, player.zone, player.x, player.z);
    if (!spot) return this.sendPrivate(client, "No hay nada que registrar cerca.");

    // Stop walking: otherwise a held stick would cancel the search on the next message.
    this.intents.delete(client.sessionId);
    this.searches.start(client.sessionId, spot, () => this.finishSearch(client.sessionId, spot));
    player.doing = `Registra ${spot.nombre}`;
    this.narrate(`${player.name} registra ${spot.nombre}…`);
    this.sendPrivate(client, `Registras ${spot.nombre}…`);
  }

  /** Loot is fixed per furniture: the spot id is the furniture id. */
  private finishSearch(sessionId: string, spot: SearchSpot): void {
    const player = this.state.players.get(sessionId);
    if (player) player.doing = "";
    const item = this.hidden.searchFurniture(sessionId, spot.id);
    this.chronicle.searched(sessionId);
    if (item) this.chronicle.found(sessionId, item);
    const client = this.clients.getById(sessionId);
    // Cancelled on drop, so the client should be here; if not, the item is still in the inventory.
    if (!client) return;
    if (!item) return this.sendPrivate(client, `${capitalize(spot.nombre)}: nada.`);
    const readable = this.story.textos[item] ? ". Léelo en tu inventario." : "";
    this.sendPrivate(client, `En ${spot.nombre} encuentras: ${item}${readable}`);
  }

  /** Opens the locked door in reach if this player carries its key. Opening is public: everyone hears it. */
  private handleOpenDoor(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player || this.state.phase !== "explorando" || this.monster.controller === client.sessionId) return;
    const door = nearestLockedDoor(this.lockedDoors, player.zone, player.x, player.z);
    if (!door) return this.sendPrivate(client, "No hay ninguna puerta cerrada cerca.");
    if (!this.hidden.inventoryOf(client.sessionId).includes(door.llave)) {
      return this.sendPrivate(client, "Está cerrada con llave, y tú no la tienes.");
    }
    this.lockedDoors.splice(this.lockedDoors.indexOf(door), 1);
    this.colliders.splice(this.colliders.indexOf(door.hoja), 1);
    this.state.lockedDoors.splice(this.state.lockedDoors.indexOf(door.id), 1);
    this.monster.houseChanged();
    this.chronicle.openedDoor(client.sessionId);
    const beyond = door.entre.find((id) => id !== player.zone) ?? player.zone;
    this.announce(this.narrator.line("abrePuerta", { nombre: player.name, cuarto: this.zoneName(beyond) }));
  }

  /** Hands an item to someone close. The TV shows that something changed hands, never what. */
  private handleGive(client: Client, message: unknown): void {
    const request = parseGive(message);
    const giver = this.state.players.get(client.sessionId);
    if (!request || !giver || request.a === client.sessionId) return;
    if (this.state.phase !== "explorando" || this.monster.controller === client.sessionId) return;
    // Whoever steers the monster CAN receive: refusing would tell the giver who the traitor is.
    const receiver = this.state.players.get(request.a);
    if (!receiver?.connected || !canReach(giver, receiver)) return this.sendPrivate(client, "Ya no está a tu alcance.");
    if (!this.hidden.giveItem(client.sessionId, request.a, request.objeto)) return this.sendPrivate(client, "Ya no tienes ese objeto.");
    this.chronicle.gave(client.sessionId);
    this.narrate(`${giver.name} le entrega algo a ${receiver.name}.`);
    this.sendPrivate(client, `Le das a ${receiver.name}: ${request.objeto}`);
    this.notifyPrivate(request.a, `${giver.name} te da: ${request.objeto}`);
  }

  /** Fixed-rate tick: applies every intent with collision. Nobody moves in the lobby. */
  private simulate(dt: number): void {
    if (this.state.phase !== "explorando") return;
    for (const [sessionId, intent] of this.intents) {
      const player = this.state.players.get(sessionId);
      if (!player) continue;
      const next = stepPosition(player, intent, dt, this.colliders);
      if (next.x === player.x && next.z === player.z) continue;
      const entered = this.placePlayer(player, next.x, next.z);
      if (entered === "nuevo") this.chronicle.discoveredRoom(sessionId);
      if (entered) this.narrateRoomEntry(player, entered === "nuevo");
    }
    this.chronicle.tick(dt);
    if (this.monster.controller) this.chronicle.steeredMonster(this.monster.controller, dt);
    this.runScares(dt);
    this.runMonster(dt);
    this.runStory(dt);
    if (this.progress.finished) return this.endGame("ganada");
    this.runRitual(dt);
    this.runCandle(dt);
    if (this.candle.height === 0) return this.endGame("perdida");
    if (this.narrator.tick(dt)) this.fillSilence();
  }

  /** First visit: the narrator presents the room. Afterwards it's just a line in the feed. */
  private narrateRoomEntry(player: PlayerState, firstVisit: boolean): void {
    const cuarto = this.zoneName(player.zone);
    this.narrate(`${player.name} entra en ${cuarto}.`);
    if (!firstVisit) return;
    const own = this.scenario.zonas.find((z) => z.id === player.zone)?.locucion;
    this.announce(own ?? this.narrator.line("descubre", { nombre: player.name, cuarto }));
  }

  /** Nothing said for a while: point at someone who is alone, or let the house speak. */
  private fillSilence(): void {
    const here = [...this.state.players.values()].filter((p) => p.connected);
    const alone = here.length > 1 ? here.filter((p) => here.every((o) => o === p || o.zone !== p.zone)) : [];
    const pick = alone[Math.floor(Math.random() * alone.length)];
    this.announce(pick ? this.narrator.line("solo", { nombre: pick.name, cuarto: this.zoneName(pick.zone) }) : this.narrator.line("silencio"));
  }

  // ---------- story ----------

  /** Checked every tick (cheap) so no way of getting an item or entering a room can be missed. */
  private runStory(dt: number): void {
    const completed = this.progress.advance(this.storyWorld);
    if (completed.length > 0) this.sendObjective();
    for (const { monstruo } of completed) {
      // Already inside (TV tools): a new order would restart it and take it away from its traitor.
      if (monstruo && !(monstruo !== "fuera" && this.state.monster.active)) this.orderMonster(monstruo);
    }
    const hint = this.progress.tickHints(dt);
    if (hint) this.announce(hint);
  }

  private runRitual(dt: number): void {
    if (!this.progress.needsRitual) return;
    const here = [...this.state.players].filter(([, p]) => p.connected);
    const together = here.length > 0 && here.every(([, p]) => p.zone === this.story.ritual.cuarto);
    this.onRitual(this.ritual.tick(dt, together ? here.map(([id]) => id) : null));
  }

  private onRitual(event: RitualEvent | null): void {
    if (!event) return;
    if (event === "empieza") this.announce(this.narrator.line("ritualEmpieza"));
    if (event === "ronda") this.announce(this.narrator.line("ritualRonda"));
    if (event === "falla") this.announce(this.hurtCandle("ritual", this.narrator.line("ritualFalla")));
    // Every event deals new symbols (or takes them away).
    this.sendPrivateToAll();
  }

  private runCandle(dt: number): void {
    const monsterInside = this.state.monster.active;
    const warning = this.candle.tick(dt, monsterInside);
    this.state.candle = this.candle.height;
    this.state.candleFast = this.candle.isFast(monsterInside);
    if (warning) this.announce(this.narrator.line(warning));
  }

  /** Adds what it did to the candle, if anything: the table has to learn what makes it burn. */
  private hurtCandle(cause: CandleHit, line: string): string {
    return this.candle.hit(cause) ? `${line} ${this.narrator.line("velaPierde")}` : line;
  }

  /** Phones only: the TV would give away that someone just found something. */
  private sendObjective(text = this.progress.objective): void {
    for (const client of this.clients) {
      if (this.state.players.has(client.sessionId)) client.send("objetivo", text);
    }
  }

  private carriedItems(zoneId?: string): ReadonlySet<string> {
    // In a given room they must really be there: an offline phone can't take part.
    const holders = [...this.state.players].filter(([, p]) => zoneId === undefined || (p.connected && p.zone === zoneId));
    return new Set(holders.flatMap(([id]) => this.hidden.inventoryOf(id)));
  }

  // ---------- monster ----------

  /** Message from the TV's tools panel (see client/src/tv/tools.ts). */
  private handleMonsterOrder(client: Client, raw: unknown): void {
    if (client.sessionId !== this.tvSessionId || this.state.phase !== "explorando") return;
    if (MONSTER_ORDERS.includes(raw as MonsterOrder)) this.orderMonster(raw as MonsterOrder);
  }

  /**
   * The one entry point to use the monster; story events should call this too.
   * Narration is the same for "ia" and "traidor": the table must not be able to tell them apart.
   */
  private orderMonster(order: MonsterOrder): void {
    const before = this.monster.controller;
    const wasInside = this.state.monster.active;
    if (order === "fuera") {
      this.monster.leave();
      if (wasInside) this.announce(this.narrator.line("monstruoSeVa"));
    } else {
      const traitor = order === "traidor" ? this.pickTraitor() : null;
      this.monster.appear(traitor, [...this.state.players.values()]);
      if (!wasInside) {
        const faster = this.candle.isFast(true) ? ` ${this.narrator.line("velaCorre")}` : "";
        this.announce(this.narrator.line("monstruoLlega") + faster);
      }
      if (traitor) this.becomeMonster(traitor);
    }
    if (before && before !== this.monster.controller) this.notifyPrivate(before, "El monstruo ya no te obedece.");
  }

  /** Random connected player. Stories will choose their own traitor once roles exist. */
  private pickTraitor(): string | null {
    const ids = [...this.state.players].filter(([, p]) => p.connected).map(([id]) => id);
    return ids[Math.floor(Math.random() * ids.length)] ?? null;
  }

  private becomeMonster(sessionId: string): void {
    this.intents.delete(sessionId);
    this.searches.cancel(sessionId);
    const player = this.state.players.get(sessionId);
    if (player) player.doing = "";
    this.notifyPrivate(sessionId, "Ves por los ojos del monstruo. No lo digas.");
  }

  /** The traitor lets go (or drops): the AI keeps it walking. No-op for anyone else. */
  private releaseMonster(sessionId: string): void {
    if (this.monster.controller !== sessionId) return;
    this.monster.release();
    this.notifyPrivate(sessionId, "Vuelves a tu cuerpo.");
  }

  private runMonster(dt: number): void {
    const prey: Prey[] = [...this.state.players]
      .filter(([id, p]) => p.connected && id !== this.monster.controller)
      .map(([id, p]) => ({ id, x: p.x, z: p.z, zone: p.zone }));
    const { enteredZone, reached } = this.monster.tick(dt, prey);
    if (enteredZone && prey.some((p) => p.zone === enteredZone)) {
      this.announce(this.narrator.line("monstruoCerca", { cuarto: this.zoneName(enteredZone) }));
    }
    if (!reached) return;
    this.chronicle.caught(reached.id);
    // Only a scare for now: losing sanity here is still an open decision (INIT, section 7).
    this.announce(this.hurtCandle("monstruo", this.narrator.line("monstruoAlcanza", { nombre: this.state.players.get(reached.id)?.name })));
    this.sendScare(reached.zone, { tipo: "apagon", x: this.state.monster.x, z: this.state.monster.z });
  }

  /** Lets the house scare an occupied room; only the phones inside get it (with the exact point). */
  private runScares(dt: number): void {
    if (!this.scares) return;
    // Offline phones don't count: scaring an empty-looking room wastes the room's cooldown.
    const occupied = new Set([...this.state.players.values()].filter((p) => p.connected).map((p) => p.zone));
    const scare = this.scares.tick(dt, occupied);
    if (!scare) return;
    this.sendScare(scare.zone.id, scare.event);
    this.announce(this.hurtCandle(scare.event.tipo, this.narrator.line(scare.event.tipo, { cuarto: this.zoneName(scare.zone.id) })));
  }

  /** Scare for the phones in that room. The TV only learns WHICH room: its bell moves. */
  private sendScare(zoneId: string, event: ScareEvent): void {
    for (const client of this.clients) {
      if (this.state.players.get(client.sessionId)?.zone === zoneId) client.send("susto", event);
    }
    this.sendToTv("campana", zoneId);
  }

  // ---------- list of open rooms ----------

  private listingFacts(): ListingFacts {
    return {
      open: this.state.open,
      tvConnected: this.tvConnected,
      inLobby: this.state.phase === "espera",
      names: [...this.state.players.values()].map((p) => p.name),
      maxPlayers: MAX_PLAYERS,
    };
  }

  /**
   * Call after anything that changes who can enter. Colyseus' "private" only hides the room from
   * the list: the code and the QR keep working. Not `lock()`: that would also refuse the code.
   */
  private updateListing(): void {
    const facts = this.listingFacts();
    const listing = { private: !isListed(facts), metadata: describeHouse(facts) };
    const key = JSON.stringify(listing);
    if (key === this.listingKey) return;
    this.listingKey = key;
    this.setMatchmaking(listing).catch((err: unknown) => {
      // Retried on the next change; the game itself doesn't depend on the list.
      this.listingKey = "";
      console.error("No se pudo actualizar la lista de salas:", err);
    });
  }

  // ---------- helpers ----------

  /** Only what stays the same between rematches; prepareGame fills in the rest. */
  private buildInitialState(): MansionState {
    const state = new MansionState();
    state.scenarioName = this.story.nombre;
    // Schema numbers start undefined, not 0: `round += 1` would give NaN later.
    state.round = 0;
    state.secondsLeft = 0;
    state.monster = new MonsterState();
    state.ritual = new RitualState();
    for (const def of this.scenario.zonas) {
      const zone = new ZoneState();
      zone.name = def.nombre;
      zone.neighbors.push(...def.vecinas);
      state.zones.set(def.id, zone);
    }
    return state;
  }

  /**
   * Single place that moves a player: zone is always derived from position, so the
   * two can't drift apart (the TV map and nearest-furniture search both trust `zone`).
   * @returns null if still in the same room; otherwise whether anyone had been in the new one.
   */
  private placePlayer(player: PlayerState, x: number, z: number): "nuevo" | "conocido" | null {
    player.x = x;
    player.z = z;
    const zone = zoneAt(this.scenario, x, z);
    // Outside every room should be impossible (walls); keep the last zone rather than an empty one.
    if (!zone || zone.id === player.zone) return null;
    player.zone = zone.id;
    const zoneState = this.state.zones.get(zone.id);
    const known = zoneState?.explored ?? true;
    if (zoneState) zoneState.explored = true;
    return known ? "conocido" : "nuevo";
  }

  private narrate(line: string): void {
    this.state.log.push(line);
    while (this.state.log.length > MAX_LOG_LINES) this.state.log.shift();
  }

  /** Feed line the TV narrator also says out loud: keep it for moments that matter. */
  private announce(line: string): void {
    this.narrate(line);
    this.narrator.spoke();
    this.sendToTv("locucion", line);
  }

  private sendToTv(type: string, payload: unknown): void {
    if (this.tvSessionId) this.clients.getById(this.tvSessionId)?.send(type, payload);
  }

  /** Room name as used inside a sentence: "el ático". */
  private zoneName(zoneId: string): string {
    const zone = this.scenario.zonas.find((z) => z.id === zoneId);
    if (!zone) return zoneId;
    return zone.articulo ? `${zone.articulo} ${zone.nombre.toLowerCase()}` : zone.nombre;
  }

  private sendPrivateToAll(): void {
    for (const client of this.clients) {
      if (this.state.players.has(client.sessionId)) this.sendPrivate(client);
    }
  }

  private notifyPrivate(sessionId: string, aviso: string): void {
    const client = this.clients.getById(sessionId);
    if (client) this.sendPrivate(client, aviso);
  }

  private sendPrivate(client: Client, aviso?: string): void {
    const payload: PrivateUpdate = {
      inventario: this.hidden.inventoryOf(client.sessionId).map((nombre) => ({ nombre, texto: this.story.textos[nombre] })),
      registrando: this.searches.spotOf(client.sessionId)?.nombre,
      simbolos: this.ritual.symbolsOf(client.sessionId),
      monstruo: this.monster.controller === client.sessionId,
      aviso,
    };
    client.send("privado", payload);
  }

  /**
   * Picks a code not used by another live room.
   * @throws Error after CODE_ATTEMPTS collisions (only with thousands of rooms).
   */
  private async uniqueRoomCode(): Promise<string> {
    for (let i = 0; i < CODE_ATTEMPTS; i++) {
      const code = generateRoomCode();
      const taken = await matchMaker.query({ roomId: code });
      if (taken.length === 0) return code;
    }
    throw new Error("No se pudo generar un código de sala libre.");
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
