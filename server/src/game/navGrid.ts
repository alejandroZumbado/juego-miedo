import { isBlocked } from "./movement.ts";
import type { Rect } from "./scenarioGeometry.ts";

// Half a door's free width still fits 2 cells, so paths never miss a doorway.
const CELL = 0.25;
// Sampling step for the straight-line check (smaller than a cell: no corner gets skipped).
const SIGHT_STEP = 0.1;

export interface Point {
  x: number;
  z: number;
}

/**
 * Walkable grid of the house for anything that moves without a human (today: the monster).
 * Built from the same colliders as player movement, so it can't path through a wall.
 */
export class NavGrid {
  private readonly minX: number;
  private readonly minZ: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly free: boolean[];

  constructor(rooms: readonly Rect[], colliders: Rect[]) {
    this.minX = Math.min(...rooms.map((r) => r.x));
    this.minZ = Math.min(...rooms.map((r) => r.z));
    this.cols = Math.ceil((Math.max(...rooms.map((r) => r.x + r.ancho)) - this.minX) / CELL);
    this.rows = Math.ceil((Math.max(...rooms.map((r) => r.z + r.fondo)) - this.minZ) / CELL);
    const inRoom = (p: Point) => rooms.some((r) => p.x >= r.x && p.x <= r.x + r.ancho && p.z >= r.z && p.z <= r.z + r.fondo);
    this.free = Array.from({ length: this.cols * this.rows }, (_, i) => {
      const p = this.center(i);
      return inRoom(p) && !isBlocked(p, colliders);
    });
  }

  /** Waypoints from → to (already straightened), or [] if there is no way. */
  findPath(from: Point, to: Point): Point[] {
    const start = this.nearestFree(from);
    const goal = this.nearestFree(to);
    if (start === null || goal === null) return [];
    const cameFrom = new Map<number, number>([[start, start]]);
    const queue = [start];
    for (let head = 0; head < queue.length && !cameFrom.has(goal); head++) {
      for (const next of this.neighbors(queue[head])) {
        if (cameFrom.has(next)) continue;
        cameFrom.set(next, queue[head]);
        queue.push(next);
      }
    }
    if (!cameFrom.has(goal)) return [];
    const path: Point[] = [];
    for (let c = goal; c !== start; c = cameFrom.get(c)!) path.push(this.center(c));
    return this.straighten(this.center(start), path.reverse());
  }

  /** Closest walkable point to `p` (room centers may have a table on them). */
  nearestPoint(p: Point): Point | null {
    const cell = this.nearestFree(p);
    return cell === null ? null : this.center(cell);
  }

  /** Grid paths are staircases; keep only the corners so the walk looks natural. */
  private straighten(start: Point, path: Point[]): Point[] {
    const result: Point[] = [];
    let anchor = start;
    path.forEach((point, i) => {
      const next = path[i + 1];
      if (next && this.clearLine(anchor, next)) return;
      result.push(point);
      anchor = point;
    });
    return result;
  }

  private clearLine(a: Point, b: Point): boolean {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / SIGHT_STEP));
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      if (!this.free[this.cellAt({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k })]) return false;
    }
    return true;
  }

  private neighbors(cell: number): number[] {
    const col = cell % this.cols;
    const around = [cell - this.cols, cell + this.cols];
    // Without these checks the grid would wrap around its east/west edges.
    if (col > 0) around.push(cell - 1);
    if (col < this.cols - 1) around.push(cell + 1);
    return around.filter((c) => this.free[c]);
  }

  private nearestFree(p: Point): number | null {
    const direct = this.cellAt(p);
    if (this.free[direct]) return direct;
    let best: number | null = null;
    let bestDistance = Infinity;
    for (let i = 0; i < this.free.length; i++) {
      if (!this.free[i]) continue;
      const c = this.center(i);
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d >= bestDistance) continue;
      best = i;
      bestDistance = d;
    }
    return best;
  }

  private cellAt(p: Point): number {
    const col = Math.min(this.cols - 1, Math.max(0, Math.floor((p.x - this.minX) / CELL)));
    const row = Math.min(this.rows - 1, Math.max(0, Math.floor((p.z - this.minZ) / CELL)));
    return row * this.cols + col;
  }

  private center(cell: number): Point {
    return { x: this.minX + ((cell % this.cols) + 0.5) * CELL, z: this.minZ + (Math.floor(cell / this.cols) + 0.5) * CELL };
  }
}
