import { Room, matchMaker, type Client } from "colyseus";
import { MansionState, PlayerState, ZoneState } from "../state.ts";
import { loadScenario, type Scenario, type ZoneDef } from "../game/scenario.ts";
import { HiddenState } from "../game/hiddenState.ts";
import { generateRoomCode } from "../game/roomCode.ts";

const MAX_PLAYERS = 10;
const MAX_LOG_LINES = 30;
const MAX_NAME_LENGTH = 16;
const CODE_ATTEMPTS = 10;
// Long enough to unlock the phone, answer a message or reload the page.
const RECONNECT_SECONDS = 120;

type Role = "tv" | "player";

/** Private payload sent only to one phone. */
export interface PrivateUpdate {
  inventario: readonly string[];
  aviso?: string;
}

/**
 * One game session. The TV creates it and narrates; phones join by code.
 * Server is authoritative: clients only send intents ("mover", "buscar").
 */
export class MansionRoom extends Room<{ state: MansionState }> {
  // 10 players + 1 TV.
  maxClients = MAX_PLAYERS + 1;
  // Flood guard: a phone has no reason to send more than this.
  maxMessagesPerSecond = 10;

  private scenario!: Scenario;
  private hidden!: HiddenState;
  private tvSessionId: string | null = null;

  async onCreate(): Promise<void> {
    this.roomId = await this.uniqueRoomCode();
    this.scenario = loadScenario();
    this.hidden = new HiddenState(this.scenario);
    this.setState(this.buildInitialState());

    this.onMessage("mover", (client, message: unknown) => this.handleMove(client, message));
    this.onMessage("buscar", (client) => this.handleSearch(client));
    this.onMessage("listo", (client) => {
      if (this.state.players.has(client.sessionId)) this.sendPrivate(client);
    });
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
    player.zone = this.scenario.inicio;
    player.sanity = 100;
    player.connected = true;
    this.state.players.set(client.sessionId, player);
    this.hidden.addPlayer(client.sessionId);

    // No private send here: it can arrive before the phone registers its handler
    // and get dropped. The phone asks with "listo" once it's listening.
    this.narrate(`${name} cruza la puerta de la mansión.`);
  }

  // ---------- actions ----------

  private handleMove(client: Client, message: unknown): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    const target = (message as { zona?: unknown } | null)?.zona;
    const current = this.zoneDef(player.zone);
    // Validate on the server: a tampered client could ask to teleport anywhere.
    if (typeof target !== "string" || !current?.vecinas.includes(target)) {
      return this.sendPrivate(client, "No puedes ir ahí desde aquí.");
    }
    player.zone = target;
    const zone = this.state.zones.get(target);
    if (zone) zone.explored = true;
    this.narrate(`${player.name} entra en ${zone?.name ?? target}.`);
  }

  private handleSearch(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    const item = this.hidden.searchZone(client.sessionId, player.zone);
    // Public line says WHAT happened, never the result (core design rule).
    this.narrate(`${player.name} registra ${this.state.zones.get(player.zone)?.name ?? "la zona"}…`);
    this.sendPrivate(client, item ? `Encontraste: ${item}` : "No encuentras nada.");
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

  private zoneDef(id: string): ZoneDef | undefined {
    return this.scenario.zonas.find((z) => z.id === id);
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
