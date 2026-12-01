import { Room, matchMaker, type Client } from "colyseus";
import { MansionState, PlayerState, ZoneState } from "../state.ts";
import { loadScenario, spawnPoint, zoneAt, type Scenario } from "../game/scenario.ts";
import { HiddenState } from "../game/hiddenState.ts";
import { generateRoomCode } from "../game/roomCode.ts";
import { buildColliders, parseMove, stepPosition, type MoveIntent } from "../game/movement.ts";
import type { Rect } from "../game/scenarioGeometry.ts";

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
  // Latest stick input per player. Server-only: intent is not state anyone else needs.
  private readonly intents = new Map<string, MoveIntent>();
  private tvSessionId: string | null = null;

  async onCreate(): Promise<void> {
    this.roomId = await this.uniqueRoomCode();
    this.scenario = loadScenario();
    this.colliders = buildColliders(this.scenario);
    this.hidden = new HiddenState(this.scenario);
    this.setState(this.buildInitialState());

    this.onMessage("empezar", (client) => this.handleStart(client));
    this.onMessage("mover", (client, message: unknown) => this.handleMove(client, message));
    this.onMessage("listo", (client) => {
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
    const player = this.state.players.get(client.sessionId);
    if (player) {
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
    this.narrate("Las puertas se cierran tras ustedes. Empieza la noche.");
  }

  /** Stores the latest stick input; it's applied on the next simulation tick, not here. */
  private handleMove(client: Client, message: unknown): void {
    const player = this.state.players.get(client.sessionId);
    const move = parseMove(message);
    if (!player || !move) return;
    this.intents.set(client.sessionId, { dx: move.dx, dz: move.dz });
    // Facing is cosmetic (flashlight direction), so the phone's value is trusted as-is.
    if (move.facing !== undefined) player.facing = move.facing;
  }

  /** Fixed-rate tick: applies every intent with collision. Nobody moves in the lobby. */
  private simulate(dt: number): void {
    if (this.state.phase !== "explorando") return;
    for (const [sessionId, intent] of this.intents) {
      const player = this.state.players.get(sessionId);
      if (!player) continue;
      const next = stepPosition(player, intent, dt, this.colliders);
      if (next.x === player.x && next.z === player.z) continue;
      if (this.placePlayer(player, next.x, next.z)) {
        this.narrate(`${player.name} entra en ${this.state.zones.get(player.zone)?.name ?? player.zone}.`);
      }
    }
  }

  // ---------- helpers ----------

  private buildInitialState(): MansionState {
    const state = new MansionState();
    state.scenarioName = this.scenario.nombre;
    state.phase = "espera";
    // Schema numbers start undefined, not 0: `round += 1` would give NaN later.
    state.round = 0;
    state.secondsLeft = 0;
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

  private narrate(line: string): void {
    this.state.log.push(line);
    while (this.state.log.length > MAX_LOG_LINES) this.state.log.shift();
  }

  private sendPrivate(client: Client, aviso?: string): void {
    const payload: PrivateUpdate = { inventario: this.hidden.inventoryOf(client.sessionId), aviso };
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
