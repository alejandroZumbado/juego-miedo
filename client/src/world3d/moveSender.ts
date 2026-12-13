import type { MoveMessage } from "../shared/types.ts";

// ~15 messages/s while the stick moves (the server disconnects floods: MansionRoom.maxMessagesPerSecond).
const MIN_INTERVAL = 1 / 15;
// Smaller changes aren't worth a message: a resting thumb jitters by a few percent.
const DIR_EPSILON = 0.05;
const FACING_EPSILON = 0.05; // ~3°

/**
 * Turns per-frame input into "mover" messages: only when something changed, at most
 * ~15/s, but a STOP is always sent at once (a late stop = walking into the next room).
 */
export class MoveSender {
  private last: MoveMessage | null = null;
  private sinceLast = Infinity;

  constructor(private readonly send: (msg: MoveMessage) => void) {}

  update(dt: number, msg: MoveMessage): void {
    this.sinceLast += dt;
    if (this.last && !changed(this.last, msg)) return;
    const stopping = msg.dx === 0 && msg.dz === 0;
    if (!stopping && this.sinceLast < MIN_INTERVAL) return;
    this.send(msg);
    this.last = msg;
    this.sinceLast = 0;
  }

  /** Forces the next update to send: after a reconnect the server forgot our intent. */
  reset(): void {
    this.last = null;
  }
}

function changed(a: MoveMessage, b: MoveMessage): boolean {
  const stopChanged = (a.dx === 0 && a.dz === 0) !== (b.dx === 0 && b.dz === 0);
  return (
    stopChanged ||
    Math.abs(a.dx - b.dx) > DIR_EPSILON ||
    Math.abs(a.dz - b.dz) > DIR_EPSILON ||
    Math.abs(Math.atan2(Math.sin(b.facing - a.facing), Math.cos(b.facing - a.facing))) > FACING_EPSILON
  );
}
