/**
 * Pure 2D floor-plan math for scenarios (meters, X = east, Z = south, like Three.js).
 * Kept apart from loading/validation so the future movement simulation and
 * wall generation can reuse it without pulling in the JSON.
 */

/** Axis-aligned rectangle on the floor: (x, z) is the top-left (north-west) corner. */
export interface Rect {
  x: number;
  z: number;
  ancho: number;
  fondo: number;
}

/** Wall segment two rooms share. `eje` = axis the wall runs along. */
export interface SharedWall {
  eje: "x" | "z";
  /** Fixed coordinate of the wall line (z if eje = "x", x if eje = "z"). */
  linea: number;
  desde: number;
  hasta: number;
}

// Float JSON coords (0.1 + 0.2…) must not turn "touching" into "overlapping".
const EPS = 1e-6;

/** True if the rectangles share area; merely touching edges is allowed (walls are shared). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.ancho - EPS &&
    b.x < a.x + a.ancho - EPS &&
    a.z < b.z + b.fondo - EPS &&
    b.z < a.z + a.fondo - EPS
  );
}

/** True if `inner` lies fully inside `outer` (edges may coincide). */
export function rectInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.z >= outer.z - EPS &&
    inner.x + inner.ancho <= outer.x + outer.ancho + EPS &&
    inner.z + inner.fondo <= outer.z + outer.fondo + EPS
  );
}

/** Rectangle of the given size centered on (cx, cz). */
export function rectAround(cx: number, cz: number, ancho: number, fondo: number): Rect {
  return { x: cx - ancho / 2, z: cz - fondo / 2, ancho, fondo };
}

/**
 * Footprint in world coords of a piece of furniture placed at (x, z) local to its room.
 * Only multiples of 90° are allowed, so the footprint stays an AABB (cheap collision);
 * 90/270 swap width and depth.
 */
export function footprint(room: Rect, x: number, z: number, giro: number, ancho: number, fondo: number): Rect {
  const quarterTurn = giro % 180 !== 0;
  return rectAround(room.x + x, room.z + z, quarterTurn ? fondo : ancho, quarterTurn ? ancho : fondo);
}

/** Overlap length of [a1, a2] and [b1, b2] (0 if disjoint). */
function overlap1d(a1: number, a2: number, b1: number, b2: number): number {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

/** Wall segment shared by two adjacent rooms, or null if they don't touch along an edge. */
export function sharedWall(a: Rect, b: Rect): SharedWall | null {
  const sameLine = (p: number, q: number) => Math.abs(p - q) < EPS;
  // Side by side (east/west): wall runs along Z.
  for (const [left, right] of [[a, b], [b, a]] as const) {
    if (sameLine(left.x + left.ancho, right.x)) {
      const desde = Math.max(left.z, right.z);
      const len = overlap1d(left.z, left.z + left.fondo, right.z, right.z + right.fondo);
      if (len > EPS) return { eje: "z", linea: right.x, desde, hasta: desde + len };
    }
  }
  // Stacked (north/south): wall runs along X.
  for (const [top, bottom] of [[a, b], [b, a]] as const) {
    if (sameLine(top.z + top.fondo, bottom.z)) {
      const desde = Math.max(top.x, bottom.x);
      const len = overlap1d(top.x, top.x + top.ancho, bottom.x, bottom.x + bottom.ancho);
      if (len > EPS) return { eje: "x", linea: bottom.z, desde, hasta: desde + len };
    }
  }
  return null;
}
