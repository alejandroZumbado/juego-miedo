import type { Client, Room, RoomAvailable } from "@colyseus/sdk";

/** Keep equal to the server's (server/src/game/listing.ts): rooms of another version aren't listed. */
const GAME_VERSION = 1;

/** Mirror of server OpenHouse, plus the code to enter. */
export interface OpenHouse {
  code: string;
  /** First player inside; "" = nobody yet. */
  anfitrion: string;
  jugadores: number;
  maximo: number;
}

/**
 * "despertando": the free server sleeps when nobody plays and takes ~30 s to start, so a slow
 * first answer is normal and must not look like an empty or broken list.
 */
export type ListStatus = "buscando" | "despertando" | "lista" | "sinInternet" | "sinServidor";

// An awake server answers well before this.
const WAKING_AFTER_MS = 3000;
// Render can take longer than its usual 30 s; past this, something is really wrong.
const GIVE_UP_AFTER_MS = 120_000;
const RETRY_MS = 3000;

/**
 * Live list of open rooms, from Colyseus' LobbyRoom. It pushes every change, so there's no polling.
 * Runs between start() and stop(): while connected it keeps the free server awake.
 */
export class OpenHouses {
  houses: OpenHouse[] = [];
  status: ListStatus = "buscando";
  private lobby: Room | null = null;
  /** Grows with each start/stop: lets a slow connection notice it's no longer wanted. */
  private attempt = 0;
  private running = false;

  constructor(
    private readonly client: Client,
    private readonly onChange: () => void,
  ) {
    addEventListener("online", () => this.running && !this.lobby && this.start());
    // Even with a lobby: its dead connection can take minutes to notice, showing houses nobody can reach.
    addEventListener("offline", () => this.running && this.start());
  }

  start(): void {
    this.stop();
    this.running = true;
    void this.connect(++this.attempt);
  }

  stop(): void {
    this.running = false;
    this.attempt++;
    const lobby = this.lobby;
    this.lobby = null;
    // Already closed is fine: leaving was the point.
    lobby?.leave().catch(() => {});
  }

  /** By hand: the full list again, or a new try if there was no connection. */
  refresh(): void {
    if (this.lobby) this.lobby.send("filter", FILTER);
    else this.start();
  }

  private async connect(attempt: number): Promise<void> {
    const startedAt = Date.now();
    this.set("buscando", []);
    const waking = setTimeout(() => {
      if (attempt === this.attempt && this.status === "buscando") this.set("despertando", []);
    }, WAKING_AFTER_MS);
    try {
      while (attempt === this.attempt) {
        // Only `false` is reliable; "online" may still mean a Wi-Fi without internet.
        if (!navigator.onLine) return this.set("sinInternet", []);
        try {
          const lobby = await this.client.joinOrCreate("lobby", { filter: FILTER });
          if (attempt !== this.attempt) return void lobby.leave().catch(() => {});
          return this.listen(lobby, attempt);
        } catch (err) {
          console.warn("La lista de casas aún no responde:", err);
        }
        if (Date.now() - startedAt > GIVE_UP_AFTER_MS) {
          if (attempt === this.attempt) this.set("sinServidor", []);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    } finally {
      clearTimeout(waking);
    }
  }

  private listen(lobby: Room, attempt: number): void {
    this.lobby = lobby;
    // The lobby keeps no seats: reconnecting the same one always fails, so a new one is joined below.
    lobby.reconnection.enabled = false;
    lobby.onMessage("rooms", (rooms: RoomAvailable[]) => this.set("lista", rooms.map(toHouse)));
    lobby.onMessage("+", ([code, room]: [string, RoomAvailable]) => {
      const house = toHouse(room);
      const known = this.houses.some((h) => h.code === code);
      // Updated in place: rows that jump around get the wrong one tapped.
      this.set("lista", known ? this.houses.map((h) => (h.code === code ? house : h)) : [...this.houses, house]);
    });
    lobby.onMessage("-", (code: string) => this.set("lista", this.houses.filter((h) => h.code !== code)));
    lobby.onLeave(() => {
      if (attempt === this.attempt) this.start();
    });
    // "rooms" may have arrived before the handlers above existed: ask again now.
    lobby.send("filter", FILTER);
  }

  private set(status: ListStatus, houses: OpenHouse[]): void {
    this.status = status;
    this.houses = houses;
    this.onChange();
  }
}

const FILTER = { name: "mansion", metadata: { version: GAME_VERSION } };

function toHouse(room: RoomAvailable): OpenHouse {
  const { anfitrion = "", jugadores = 0, maximo = 0 } = room.metadata ?? {};
  return { code: room.roomId, anfitrion, jugadores, maximo };
}
