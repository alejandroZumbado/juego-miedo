import type { Client, Room } from "@colyseus/sdk";
import { noSuchRoom } from "../shared/net.ts";
import type { SavedSession } from "../shared/session.ts";

// The SDK handles short blips by itself. After this, HouseLink takes over: online the SDK can go on
// for minutes with a seat that no longer exists, because Render loses the close codes.
const HANDOVER_MS = 20_000;
const RETRY_MS = 2_000;
// A router without internet doesn't fail requests, it leaves them hanging.
const ATTEMPT_MS = 20_000;
// More than one answer in a row: a proxy hiccup must not make the TV abandon a live house.
const GONE_ANSWERS = 3;
// The server keeps a lost TV's seat 120 s (RECONNECT_SECONDS in MansionRoom.ts) and refuses another TV meanwhile.
const SEAT_KEPT_MS = 150_000;
// Reloaded page: a seat still taken after this is another tab's, not ours.
const SEAT_KEPT_ON_LOAD_MS = 15_000;
const PING_MS = 5_000;
const PING_LIMIT_MS = 12_000;

class TooSlow extends Error {}

interface HouseLinkEvents {
  /** Inside a house: the first time and after each comeback with a new connection. Register every handler here. */
  onRoom(room: Room): void;
  /** Connection lost; it keeps trying by itself. */
  onLost(): void;
  /** The SDK recovered the same connection (short blip). */
  onBack(room: Room): void;
  /** The house no longer exists. Final: only a new house helps. */
  onGone(): void;
}

/**
 * Keeps the TV in its house however long the network is gone. The house outlives the TV while there are
 * phones inside, so after the seat expires the TV enters the same code again as a new screen.
 */
export class HouseLink {
  private room: Room | null = null;
  /** Also kept here: the browser may block sessionStorage. */
  private token = "";

  constructor(
    private readonly client: Client,
    private readonly session: SavedSession,
    private readonly events: HouseLinkEvents,
  ) {}

  /**
   * Page load: back to the saved house, or a new one if there is none.
   * Reloading must NOT create a new room while the old one lives: phones would be stranded there.
   * @throws if a new house can't be created.
   */
  async open(options: object): Promise<void> {
    this.token = this.session.load() ?? "";
    const saved = this.token ? await this.comeBack(SEAT_KEPT_ON_LOAD_MS) : null;
    this.enter(saved ?? (await this.client.create("mansion", { role: "tv", ...options })));
  }

  send(type: string, payload?: unknown): void {
    this.room?.send(type, payload);
  }

  private enter(room: Room): void {
    this.room = room;
    this.token = room.reconnectionToken;
    this.session.track(room);
    let handover: ReturnType<typeof setTimeout> | undefined;
    let stopWatch: (() => void) | undefined;
    const lost = (): void => {
      if (this.room !== room) return;
      clearTimeout(handover);
      stopWatch?.();
      this.room = null;
      // The old connection must not touch the page again.
      room.removeAllListeners();
      room.reconnection.enabled = false;
      // Still open = gone silent: leaving "not on purpose" makes the server keep our seat for the comeback.
      room.leave(!room.connection.isOpen).catch(() => {});
      this.events.onLost();
      void this.recover();
    };
    // Fires again on every failed retry: only the first one starts the countdown.
    room.onDrop(() => {
      handover ??= setTimeout(lost, HANDOVER_MS);
      this.events.onLost();
    });
    room.onReconnect(() => {
      clearTimeout(handover);
      handover = undefined;
      this.token = room.reconnectionToken;
      this.events.onBack(room);
    });
    room.onLeave(lost);
    stopWatch = watchSilence(room, lost);
    this.events.onRoom(room);
  }

  private async recover(): Promise<void> {
    const room = await this.comeBack(SEAT_KEPT_MS);
    if (room) return this.enter(room);
    this.session.clear();
    this.events.onGone();
  }

  /**
   * Tries until it gets in; without network it never gives up.
   * @param seatKeptMs how long to believe that the screen the server still sees there is us.
   * @returns null if the house is gone or has another screen.
   */
  private async comeBack(seatKeptMs: number): Promise<Room | null> {
    const code = this.token.split(":")[0];
    let gone = 0;
    let refusedSince: number | null = null;
    for (;;) {
      try {
        return await this.tryOnce(code);
      } catch (err) {
        const missing = !(err instanceof TooSlow) && (await noSuchRoom(err));
        gone = missing ? gone + 1 : 0;
        if (gone >= GONE_ANSWERS) return null;
        // Not missing, but answered with a code: the room is there and refuses a second screen.
        const refused = !missing && typeof (err as { code?: unknown } | null)?.code === "number";
        refusedSince = refused ? (refusedSince ?? Date.now()) : null;
        if (refusedSince !== null && Date.now() - refusedSince > seatKeptMs) return null;
      }
      await new Promise((r) => setTimeout(r, RETRY_MS));
    }
  }

  /** Our seat if the server still keeps it; otherwise a new one in the same house. */
  private async tryOnce(code: string): Promise<Room> {
    try {
      return await inTime(this.client.reconnect(this.token));
    } catch (err) {
      if (err instanceof TooSlow) throw err;
      return inTime(this.client.joinById(code, { role: "tv" }));
    }
  }
}

/** @throws TooSlow after ATTEMPT_MS. If the attempt gets in later it leaves at once, or it would hold the TV's seat. */
async function inTime(attempt: Promise<Room>): Promise<Room> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let late = false;
  attempt.then(
    (room) => {
      if (late) room.leave().catch(() => {});
    },
    () => {},
  );
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      late = true;
      reject(new TooSlow());
    }, ATTEMPT_MS);
  });
  try {
    return await Promise.race([attempt, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The TV only listens, so if the router loses internet the browser never notices: the house would stay
 * frozen with no warning. Asks the server regularly and calls `onSilence` when it stops answering.
 * Closing the connection and waiting for the drop isn't enough: the browser waits ~1 min for a goodbye.
 * @returns stops watching.
 */
function watchSilence(room: Room, onSilence: () => void): () => void {
  let askedAt: number | null = null;
  room.onDrop(() => (askedAt = null));
  room.onReconnect(() => (askedAt = null));
  const timer = setInterval(() => {
    if (!room.connection.isOpen) return;
    if (askedAt === null) {
      askedAt = Date.now();
      room.ping(() => (askedAt = null));
    } else if (Date.now() - askedAt > PING_LIMIT_MS) {
      onSilence();
    }
  }, PING_MS);
  return () => clearInterval(timer);
}
