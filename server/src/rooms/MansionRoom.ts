import { Room, matchMaker, type Client } from "colyseus";
import { MansionState, PlayerState, ZoneState } from "../state.ts";
import { loadScenario, spawnPoint, zoneAt, type Scenario, type ZoneDef } from "../game/scenario.ts";
import { HiddenState } from "../game/hiddenState.ts";
import { generateRoomCode } from "../game/roomCode.ts";
import { parseAction, shuffled, type PlannedAction } from "../game/actions.ts";
import { RoundController } from "../game/roundController.ts";

const MAX_PLAYERS = 10;
const MAX_LOG_LINES = 30;
const MAX_NAME_LENGTH = 16;
const CODE_ATTEMPTS = 10;
// Long enough to unlock the phone, answer a message or reload the page.
const RECONNECT_SECONDS = 120;
// Round length is a TV option (?ronda=60) until we settle on a value from playtests.
const DEFAULT_ROUND_SECONDS = 45;
const MIN_ROUND_SECONDS = 15;
const MAX_ROUND_SECONDS = 180;
const RESOLVE_SECONDS = 4;

type Role = "tv" | "player";

/** Private payload sent only to one phone. */
export interface PrivateUpdate {
  inventario: readonly string[];
  // Current secret plan, so a reloaded phone still shows what it picked.
  eleccion?: string;
  aviso?: string;
}

interface CreateOptions {
  segundosRonda?: unknown;
}

/**
 * One game session. The TV creates it and narrates; phones join by code.
 * Server is authoritative: phones only send secret intents ("elegir"); the
 * RoundController decides when they are applied.
 */
export class MansionRoom extends Room<{ state: MansionState }> {
  // 10 players + 1 TV.
  maxClients = MAX_PLAYERS + 1;
  // Flood guard: a phone has no reason to send more than this.
  maxMessagesPerSecond = 10;

  private scenario!: Scenario;
  private hidden!: HiddenState;
  private tvSessionId: string | null = null;
  private rounds!: RoundController;

  async onCreate(options: CreateOptions = {}): Promise<void> {
    this.roomId = await this.uniqueRoomCode();
    this.scenario = loadScenario();
    this.hidden = new HiddenState(this.scenario);
    this.setState(this.buildInitialState());
    this.rounds = new RoundController(
      this.clock,
      this.state,
      { choosingSeconds: roundSeconds(options.segundosRonda), resolvingSeconds: RESOLVE_SECONDS },
      () => this.resolveRound(),
    );

    this.onMessage("empezar", (client) => this.handleStart(client));
    this.onMessage("elegir", (client, message: unknown) => this.handleChoice(client, message));
    this.onMessage("listo", (client) => {
      if (this.state.players.has(client.sessionId)) this.sendPrivate(client);
    });
  }

  onDispose(): void {
    this.rounds.dispose();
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
    const player = this.state.players.get(client.sessionId);
    if (player) {
      player.connected = false;
      this.narrate(`${player.name} se desvanece entre las sombras…`);
    }
    // Same sessionId comes back on reconnect, so tvSessionId / players map stay valid.
    this.allowReconnection(client, RECONNECT_SECONDS);
    // The rest may all have chosen already: don't make them wait for a dead phone.
    this.rounds.checkEarlyFinish();
  }

  onReconnect(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    player.connected = true;
    this.narrate(`${player.name} reaparece.`);
    // Private data is re-sent when the phone says "listo" (its handlers may be new after a reload).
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
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    this.narrate(`${player.name} abandona la mansión.`);
    this.state.players.delete(client.sessionId);
    this.hidden.removePlayer(client.sessionId);
    this.rounds.checkEarlyFinish();
  }

  // ---------- join ----------

  private joinTv(client: Client): void {
    // One narrator screen per room: the TV will drive turns/events, two would conflict.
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
    player.connected = true;
    player.hasChosen = false;
    this.state.players.set(client.sessionId, player);
    this.hidden.addPlayer(client.sessionId);

    // No private send here: it can arrive before the phone registers its handler
    // and get dropped. The phone asks with "listo" once it's listening.
    this.narrate(`${name} cruza la puerta de la mansión.`);
  }

  // ---------- turns ----------

  private handleStart(client: Client): void {
    // Only the TV organizes the game (automatic narrator, no player "director").
    if (client.sessionId !== this.tvSessionId) return;
    if (this.state.players.size === 0) return this.narrate("Aún no ha llegado nadie a la mansión.");
    if (this.rounds.start()) this.narrate("Las puertas se cierran tras ustedes. Empieza la noche.");
  }

  private handleChoice(client: Client, message: unknown): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    if (this.state.phase !== "eligiendo") return this.sendPrivate(client, "Espera a la siguiente ronda.");
    const parsed = parseAction(message, this.zoneDef(player.zone));
    if (!parsed.ok) return this.sendPrivate(client, parsed.error);

    this.hidden.setChoice(client.sessionId, parsed.action);
    player.hasChosen = true;
    this.sendPrivate(client);
    this.rounds.checkEarlyFinish();
  }

  /** Applies every plan at once, in random order (fair when two search the same zone). */
  private resolveRound(): void {
    this.narrate(`— Ronda ${this.state.round} —`);
    const results = new Map<string, string>();
    for (const sessionId of shuffled([...this.state.players.keys()])) {
      results.set(sessionId, this.applyAction(sessionId, this.hidden.takeChoice(sessionId)));
    }
    for (const client of this.clients) {
      const result = results.get(client.sessionId);
      if (result) this.sendPrivate(client, result);
    }
  }

  /** @returns the private result line for that player's phone. */
  private applyAction(sessionId: string, action: PlannedAction): string {
    const player = this.state.players.get(sessionId);
    if (!player) return "";
    switch (action.tipo) {
      case "mover":
        return this.applyMove(player, action.zona);
      case "buscar":
        return this.applySearch(sessionId, player);
      case "esperar":
        this.narrate(`${player.name} se queda inmóvil, escuchando.`);
        return "Esperas en silencio.";
    }
  }

  private applyMove(player: PlayerState, zoneId: string): string {
    // Bridge until real-time movement (plan step 3): a turn-based move teleports to
    // the room's center so position and zone never disagree. Removed with actions.ts.
    const def = this.zoneDef(zoneId);
    if (def) this.placePlayer(player, def.rect.x + def.rect.ancho / 2, def.rect.z + def.rect.fondo / 2);
    const zone = this.state.zones.get(zoneId);
    this.narrate(`${player.name} entra en ${zone?.name ?? zoneId}.`);
    return `Llegas a ${zone?.name ?? zoneId}.`;
  }

  private applySearch(sessionId: string, player: PlayerState): string {
    const item = this.hidden.searchZone(sessionId, player.zone);
    // Public line says WHAT happened, never the result (core design rule).
    this.narrate(`${player.name} registra ${this.state.zones.get(player.zone)?.name ?? "la zona"}…`);
    return item ? `Encontraste: ${item}` : "No encuentras nada.";
  }

  // ---------- helpers ----------

  private buildInitialState(): MansionState {
    const state = new MansionState();
    state.scenarioName = this.scenario.nombre;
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
   * two can't drift apart (the TV map and loot-by-zone both trust `zone`).
   * @returns true if the player entered a different room.
   */
  private placePlayer(player: PlayerState, x: number, z: number): boolean {
    player.x = x;
    player.z = z;
    const zone = zoneAt(this.scenario, x, z);
    // Outside every room should be impossible (walls); keep the last zone rather than an empty one.
    if (!zone || zone.id === player.zone) return false;
    player.zone = zone.id;
    const zoneState = this.state.zones.get(zone.id);
    if (zoneState) zoneState.explored = true;
    return true;
  }

  private zoneDef(id: string): ZoneDef | undefined {
    return this.scenario.zonas.find((z) => z.id === id);
  }

  private narrate(line: string): void {
    this.state.log.push(line);
    while (this.state.log.length > MAX_LOG_LINES) this.state.log.shift();
  }

  private sendPrivate(client: Client, aviso?: string): void {
    const choice = this.hidden.choiceOf(client.sessionId);
    const payload: PrivateUpdate = {
      inventario: this.hidden.inventoryOf(client.sessionId),
      eleccion: choice ? this.describeChoice(choice) : undefined,
      aviso,
    };
    client.send("privado", payload);
  }

  private describeChoice(action: PlannedAction): string {
    if (action.tipo === "mover") return `Ir a ${this.state.zones.get(action.zona)?.name ?? action.zona}`;
    return action.tipo === "buscar" ? "Registrar la zona" : "Esperar";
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

/** Clamps the TV's requested round length; garbage input falls back to the default. */
function roundSeconds(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_ROUND_SECONDS;
  return Math.min(MAX_ROUND_SECONDS, Math.max(MIN_ROUND_SECONDS, Math.round(n)));
}
