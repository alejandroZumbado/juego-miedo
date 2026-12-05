import type { Clock, Delayed } from "colyseus";
import { footprintOf, type Scenario } from "./scenario.ts";
import type { Rect } from "./scenarioGeometry.ts";

/** Max gap (m) between the player's center and a piece of furniture to search it. */
export const SEARCH_RANGE = 1.2;
/** Seconds standing still to finish a search: long enough to be a risk when something hunts you. */
export const SEARCH_SECONDS = 3;

/** A searchable piece of furniture, in world coords. */
export interface SearchSpot {
  id: string;
  nombre: string;
  zona: string;
  rect: Rect;
}

/** Flattens every room's furniture into world-space search spots (built once per game). */
export function buildSearchSpots(scenario: Scenario): SearchSpot[] {
  return scenario.zonas.flatMap((zone) =>
    zone.muebles.map((f) => ({ id: f.id, nombre: f.nombre, zona: zone.id, rect: footprintOf(scenario, zone, f) })),
  );
}

/** Distance from a point to the closest edge of a rect (0 if inside). */
export function distanceToRect(x: number, z: number, r: Rect): number {
  const dx = Math.max(r.x - x, 0, x - (r.x + r.ancho));
  const dz = Math.max(r.z - z, 0, z - (r.z + r.fondo));
  return Math.hypot(dx, dz);
}

/**
 * Closest furniture in the player's own room within SEARCH_RANGE.
 * Same-room filter: through a doorway you'd otherwise search the next room's cabinet.
 */
export function nearestSpot(spots: SearchSpot[], zone: string, x: number, z: number): SearchSpot | null {
  let best: SearchSpot | null = null;
  let bestDist = SEARCH_RANGE;
  for (const spot of spots) {
    if (spot.zona !== zone) continue;
    const d = distanceToRect(x, z, spot.rect);
    if (d <= bestDist) {
      best = spot;
      bestDist = d;
    }
  }
  return best;
}

/**
 * Searches in progress (server-only): one per player, finished by a timer.
 * Knows nothing about loot; the room decides what finishing means.
 */
export class SearchTracker {
  private readonly active = new Map<string, { spot: SearchSpot; timer: Delayed }>();

  constructor(private readonly clock: Clock) {}

  /** Starts (or restarts) a search; `onDone` runs only if it isn't cancelled first. */
  start(sessionId: string, spot: SearchSpot, onDone: () => void): void {
    this.cancel(sessionId);
    const timer = this.clock.setTimeout(() => {
      this.active.delete(sessionId);
      onDone();
    }, SEARCH_SECONDS * 1000);
    this.active.set(sessionId, { spot, timer });
  }

  /** @returns true if there was a search to cancel. */
  cancel(sessionId: string): boolean {
    const entry = this.active.get(sessionId);
    if (!entry) return false;
    entry.timer.clear();
    this.active.delete(sessionId);
    return true;
  }

  spotOf(sessionId: string): SearchSpot | undefined {
    return this.active.get(sessionId)?.spot;
  }
}
