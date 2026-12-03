import { Room, matchMaker, type Client } from "colyseus";
import { MansionState, MonsterState, PlayerState, ZoneState } from "../state.ts";
import { loadScenario, spawnPoint, zoneAt, type Scenario } from "../game/scenario.ts";
import { HiddenState } from "../game/hiddenState.ts";
import { generateRoomCode } from "../game/roomCode.ts";
import { buildColliders, parseMove, stepPosition, type MoveIntent } from "../game/movement.ts";
import type { Rect } from "../game/scenarioGeometry.ts";
import { buildMapPayload, type MapPayload } from "../game/mapPayload.ts";
import { buildSearchSpots, nearestSpot, SearchTracker, type SearchSpot } from "../game/search.ts";
import { ScareDirector, type ScareEvent } from "../game/scares.ts";
import { Monster, MONSTER_ORDERS, type MonsterOrder, type Prey } from "../game/monster.ts";
import { Narrator } from "../game/narrator.ts";

const MAX_PLAYERS = 10;
const MAX_LOG_LINES = 30;
const MAX_NAME_LENGTH = 16;
const CODE_ATTEMPTS = 10;
// Long enough to unlock the phone, answer a message or reload the page.
const RECONNECT_SECONDS = 120;
// 20 Hz: smooth enough for walking (clients interpolate) and cheap for 10 players.
const SIMULATION_MS = 50;

type Role = "tv" | "player";

/** Private payload sent only to one phone. */
export interface PrivateUpdate {
  inventario: readonly string[];
  // Furniture being searched right now, so a reloaded phone can keep showing it.
  registrando?: string;
  /** True only for whoever steers the monster: that phone switches to its first-person view. */
  monstruo?: boolean;
  aviso?: string;
}

/**
 * One game session. The TV creates it and narrates; phones join by code.
 * Server is authoritative: phones only send movement INTENT ("mover"); the
 * server simulates positions and collisions, so a tampered phone can't teleport.
 */
export class MansionRoom extends Room<{ state: MansionState }> {
  // 10 players + 1 TV.
  maxClients = MAX_PLAYERS + 1;
  // Flood guard: a phone sends "mover" ~15/s while the stick moves, plus the odd action.
  maxMessagesPerSecond = 25;

  private scenario!: Scenario;
  private hidden!: HiddenState;
  private colliders!: Rect[];
  private spots!: SearchSpot[];
  private map!: MapPayload;
  private searches!: SearchTracker;
  // Created when the TV starts the game, so the "first scare" delay counts from the real start.
  private scares: ScareDirector | null = null;
  private monster!: Monster;
  private readonly narrator = new Narrator();
  private elapsed = 0;
  // Latest stick input per player. Server-only: intent is not state anyone else needs.
  private readonly intents = new Map<string, MoveIntent>();
  private tvSessionId: string | null = null;

  async onCreate(): Promise<void> {
    this.roomId = await this.uniqueRoomCode();
    this.scenario = loadScenario();
    this.colliders = buildColliders(this.scenario);
    this.spots = buildSearchSpots(this.scenario);
    this.map = buildMapPayload(this.scenario);
    this.searches = new SearchTracker(this.clock);
    this.hidden = new HiddenState(this.scenario);
    this.setState(this.buildInitialState());
    this.monster = new Monster(this.state.monster, this.scenario, this.colliders);

    this.onMessage("empezar", (client) => this.handleStart(client));
    this.onMessage("mover", (client, message: unknown) => this.handleMove(client, message));
    this.onMessage("buscar", (client) => this.handleSearch(client));
    this.onMessage("monstruo", (client, order: unknown) => this.handleMonsterOrder(client, order));
    this.onMessage("soltarMonstruo", (client) => this.releaseMonster(client.sessionId));
    // "listo" = the client's handlers exist (first join, reload or reconnect). Sending
    // earlier could arrive before them and be dropped. TV and phones both get the map.
    this.onMessage("listo", (client) => {
      client.send("mapa", this.map);
      if (this.state.players.has(client.sessionId)) this.sendPrivate(client);
    });
    this.setSimulationInterval((deltaMs) => this.simulate(deltaMs / 1000), SIMULATION_MS);
  }

  onJoin(client: Client, options: { role?: Role; name?: unknown } = {}): void {
    if (options.role === "tv") return this.joinTv(client);
    this.joinPlayer(client, options.name);
  }

  /**
   * Unplanned disconnect (screen locked, Wi-Fi blip, page reload). Keep the seat
   * and all data: phones drop constantly and losing the inventory ruins a game.
   */
  onDrop(client: Client): void {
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
    // Same sessionId comes back on reconnect, so tvSessionId / players map stay valid.
    this.allowReconnection(client, RECONNECT_SECONDS);
  }

  onReconnect(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    player.connected = true;
    this.narrate(`${player.name} reaparece.`);
    // Position lives in the public state, so it survives; private data is re-sent on "listo".
  }

  /** Final leave: consented exit or reconnection window expired. */
  onLeave(client: Client): void {
    if (client.sessionId === this.tvSessionId) {
      // Room keeps running so phones don't lose progress; a TV that comes back
      // late (after the window) has to create a new room for now.
      this.tvSessionId = null;
      this.narrate("La pantalla principal se desconectó.");
      return;
    }
    this.intents.delete(client.sessionId);
    this.searches.cancel(client.sessionId);
    this.releaseMonster(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    this.narrate(`${player.name} abandona la mansión.`);
    this.state.players.delete(client.sessionId);
    this.hidden.removePlayer(client.sessionId);
  }

  // ---------- join ----------

  private joinTv(client: Client): void {
    // One narrator screen per room: the TV drives the game, two would conflict.
    if (this.tvSessionId) throw new Error("Ya hay una pantalla principal en esta sala.");
    this.tvSessionId = client.sessionId;
  }

  private joinPlayer(client: Client, rawName: unknown): void {
    if (this.state.players.size >= MAX_PLAYERS) throw new Error("La sala está llena.");
    const name = typeof rawName === "string" ? rawName.trim().slice(0, MAX_NAME_LENGTH) : "";
    if (!name) throw new Error("Falta el nombre del jugador.");

    const player = new PlayerState();
    player.name = name;
    const spawn = spawnPoint(this.scenario, this.state.players.size);
    this.placePlayer(player, spawn.x, spawn.z);
    player.facing = 0; // Facing the camera (south), like the prototype.
    player.sanity = 100;
    player.doing = "";
    player.connected = true;
    player.hasChosen = false;
    this.state.players.set(client.sessionId, player);
    this.hidden.addPlayer(client.sessionId);

    // No private send here: it can arrive before the phone registers its handler
    // and get dropped. The phone asks with "listo" once it's listening.
    this.narrate(`${name} cruza la puerta de la mansión.`);
  }

  // ---------- game flow ----------

  private handleStart(client: Client): void {
    // Only the TV organizes the game (automatic narrator, no player "director").
    if (client.sessionId !== this.tvSessionId) return;
    if (this.state.phase !== "espera") return; // Double tap.
    if (this.state.players.size === 0) return this.narrate("Aún no ha llegado nadie a la mansión.");
    this.state.phase = "explorando";
    this.scares = new ScareDirector(this.scenario.zonas);
    this.announce(this.narrator.line("inicio"));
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
    if (this.state.phase !== "explorando") return this.sendPrivate(client, "La partida aún no empieza.");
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
    const client = this.clients.getById(sessionId);
    // Cancelled on drop, so the client should be here; if not, the item is still in the inventory.
    if (client) this.sendPrivate(client, item ? `En ${spot.nombre} encuentras: ${item}` : `${capitalize(spot.nombre)}: nada.`);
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
      if (entered) this.narrateRoomEntry(player, entered === "nuevo");
    }
    this.elapsed += dt;
    this.state.elapsed = Math.floor(this.elapsed);
    this.runScares(dt);
    this.runMonster(dt);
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
      if (!wasInside) this.announce(this.narrator.line("monstruoLlega"));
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
    // Only a scare for now: losing sanity here is still an open decision (INIT, section 7).
    this.announce(this.narrator.line("monstruoAlcanza", { nombre: this.state.players.get(reached.id)?.name }));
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
    this.announce(this.narrator.line(scare.event.tipo, { cuarto: this.zoneName(scare.zone.id) }));
  }

  /** Scare for the phones in that room. The TV only learns WHICH room: its bell moves. */
  private sendScare(zoneId: string, event: ScareEvent): void {
    for (const client of this.clients) {
      if (this.state.players.get(client.sessionId)?.zone === zoneId) client.send("susto", event);
    }
    this.sendToTv("campana", zoneId);
  }

  // ---------- helpers ----------

  private buildInitialState(): MansionState {
    const state = new MansionState();
    state.scenarioName = this.scenario.nombre;
    state.phase = "espera";
    // Schema numbers start undefined, not 0: `round += 1` would give NaN later.
    state.round = 0;
    state.secondsLeft = 0;
    state.elapsed = 0;
    state.monster = new MonsterState();
    Object.assign(state.monster, { active: false, x: 0, z: 0, facing: 0, zone: "" });
    for (const def of this.scenario.zonas) {
      const zone = new ZoneState();
      zone.name = def.nombre;
      zone.explored = def.id === this.scenario.inicio;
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

  private notifyPrivate(sessionId: string, aviso: string): void {
    const client = this.clients.getById(sessionId);
    if (client) this.sendPrivate(client, aviso);
  }

  private sendPrivate(client: Client, aviso?: string): void {
    const payload: PrivateUpdate = {
      inventario: this.hidden.inventoryOf(client.sessionId),
      registrando: this.searches.spotOf(client.sessionId)?.nombre,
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
