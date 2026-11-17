import type { Client, Room } from "@colyseus/sdk";

// Auto-reconnect retries for network blips; ~2 min total to match the server's
// RECONNECT_SECONDS window (server/src/rooms/MansionRoom.ts).
const MAX_RETRIES = 30;
const MAX_DELAY_MS = 5000;

/**
 * Remembers the reconnection token so a reloaded/killed page (mobile browsers
 * discard background tabs) can rejoin with the same seat and inventory.
 * sessionStorage (per tab, survives reload/discard): localStorage would make every
 * test tab on one PC resume the SAME player. Storage may be blocked: then no resume, never crash.
 */
export class SavedSession {
  constructor(private readonly key: string) {}

  save(room: Room): void {
    try {
      sessionStorage.setItem(this.key, room.reconnectionToken);
    } catch {
      console.warn("No se pudo guardar la sesión: recargar la página sacará al jugador.");
    }
  }

  load(): string | null {
    try {
      return sessionStorage.getItem(this.key);
    } catch {
      return null;
    }
  }

  clear(): void {
    try {
      sessionStorage.removeItem(this.key);
    } catch {
      /* nothing saved to clear */
    }
  }

  /**
   * Tries to resume the saved seat.
   * @returns the room, or null if there is no token or the window expired (token is then cleared).
   */
  async resume(client: Client): Promise<Room | null> {
    const token = this.load();
    if (!token) return null;
    try {
      return await client.reconnect(token);
    } catch {
      this.clear();
      return null;
    }
  }

  /** Common setup after join/resume: retry policy and keeping the token fresh. */
  track(room: Room): void {
    room.reconnection.maxRetries = MAX_RETRIES;
    room.reconnection.maxDelay = MAX_DELAY_MS;
    this.save(room);
    // Token may rotate after a reconnect; keep the latest one.
    room.onReconnect(() => this.save(room));
  }
}
