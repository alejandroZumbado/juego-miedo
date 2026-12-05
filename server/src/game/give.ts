/** Max distance (m) between two players to hand something over: an arm's length each. */
export const GIVE_REACH = 1.5;

/** What the phone sends to hand over an item. */
export interface GiveRequest {
  objeto: string;
  /** Public session id of who receives it. */
  a: string;
}

interface Standing {
  x: number;
  z: number;
  zone: string;
}

/** @returns null if the message isn't a valid request (a tampered phone can send anything). */
export function parseGive(raw: unknown): GiveRequest | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { objeto, a } = raw as Record<string, unknown>;
  return typeof objeto === "string" && typeof a === "string" ? { objeto, a } : null;
}

/** Same room required: nothing is passed through a wall. */
export function canReach(from: Standing, to: Standing): boolean {
  return from.zone === to.zone && Math.hypot(from.x - to.x, from.z - to.z) <= GIVE_REACH;
}
