import { DOOR_WIDTH, PLAYER_RADIUS, footprintOf, isSolid, type DoorDef, type Scenario } from "./scenario.ts";
import type { Rect } from "./scenarioGeometry.ts";

/** Walking speed in m/s (same as the prototype); running comes later as a game mechanic. */
export const WALK_SPEED = 2.2;
/** Wall thickness in meters, centered on the room edge (half on each side). */
export const WALL_THICKNESS = 0.2;

/** Normalized movement intent from a phone: direction in -1..1, never a position. */
export interface MoveIntent {
  dx: number;
  dz: number;
}

/**
 * Every solid box of the house: wall pieces (with door gaps) + furniture + solid decor.
 * Built once per room; it's also what clients will draw (plan step 5), so
 * server collision and visuals can't disagree.
 */
export function buildColliders(scenario: Scenario): Rect[] {
  const furniture = scenario.zonas.flatMap((zone) => [
    ...zone.muebles.map((f) => footprintOf(scenario, zone, f)),
    ...(zone.decoracion ?? []).filter(isSolid).map((d) => footprintOf(scenario, zone, d)),
  ]);
  return [...buildWalls(scenario), ...furniture];
}

/**
 * Wall boxes along every room edge, minus door openings. Shared edges come out
 * twice (once per room) and are deduplicated; rooms of different sizes may still
 * produce overlapping boxes, which is harmless for collision.
 */
export function buildWalls(scenario: Scenario): Rect[] {
  const walls = new Map<string, Rect>();
  for (const { rect: r } of scenario.zonas) {
    const edges = [
      { eje: "x" as const, linea: r.z, desde: r.x, hasta: r.x + r.ancho },
      { eje: "x" as const, linea: r.z + r.fondo, desde: r.x, hasta: r.x + r.ancho },
      { eje: "z" as const, linea: r.x, desde: r.z, hasta: r.z + r.fondo },
      { eje: "z" as const, linea: r.x + r.ancho, desde: r.z, hasta: r.z + r.fondo },
    ];
    for (const edge of edges) {
      for (const [desde, hasta] of cutDoors(edge, scenario.puertas)) {
        const box = wallBox(edge.eje, edge.linea, desde, hasta);
        walls.set(`${box.x.toFixed(3)},${box.z.toFixed(3)},${box.ancho.toFixed(3)},${box.fondo.toFixed(3)}`, box);
      }
    }
  }
  return [...walls.values()];
}

/** Splits an edge [desde, hasta] into the solid pieces left after removing door gaps on it. */
function cutDoors(
  edge: { eje: "x" | "z"; linea: number; desde: number; hasta: number },
  doors: DoorDef[],
): [number, number][] {
  const gaps = doors
    .filter((d) => d.eje === edge.eje && Math.abs((d.eje === "x" ? d.z : d.x) - edge.linea) < 1e-6)
    .map((d) => (d.eje === "x" ? d.x : d.z))
    .filter((center) => center > edge.desde && center < edge.hasta)
    .sort((a, b) => a - b);
  const pieces: [number, number][] = [];
  let cursor = edge.desde;
  for (const center of gaps) {
    pieces.push([cursor, center - DOOR_WIDTH / 2]);
    cursor = center + DOOR_WIDTH / 2;
  }
  pieces.push([cursor, edge.hasta]);
  return pieces.filter(([a, b]) => b - a > 1e-6);
}

/** Box that fills a doorway: the door itself while it's closed. */
export function doorLeaf(door: DoorDef): Rect {
  const center = door.eje === "x" ? door.x : door.z;
  return wallBox(door.eje, door.eje === "x" ? door.z : door.x, center - DOOR_WIDTH / 2, center + DOOR_WIDTH / 2);
}

function wallBox(eje: "x" | "z", linea: number, desde: number, hasta: number): Rect {
  const half = WALL_THICKNESS / 2;
  return eje === "x"
    ? { x: desde, z: linea - half, ancho: hasta - desde, fondo: WALL_THICKNESS }
    : { x: linea - half, z: desde, ancho: WALL_THICKNESS, fondo: hasta - desde };
}

/**
 * Moves a player circle by its intent for `dt` seconds, sliding along obstacles.
 * Axis-separated like client/src/proto/player.ts: blocked on X still lets you move on Z.
 * The circle is treated as a square of side 2·radius (cheap and good enough at this scale).
 */
export function stepPosition(
  pos: { x: number; z: number },
  intent: MoveIntent,
  dt: number,
  colliders: Rect[],
): { x: number; z: number } {
  const len = Math.hypot(intent.dx, intent.dz);
  if (len < 1e-3) return pos;
  // Analog stick: half-tilt = half speed, but never faster than full tilt.
  const step = Math.min(len, 1) * WALK_SPEED * dt;
  // Explicit copy, NOT `{ ...pos }`: pos is often a Colyseus Schema whose fields are
  // prototype getters, so spreading it yields an empty object (NaN positions).
  const next = { x: pos.x, z: pos.z };
  next.x = tryAxis(next, "x", (intent.dx / len) * step, colliders);
  next.z = tryAxis(next, "z", (intent.dz / len) * step, colliders);
  return next;
}

function tryAxis(pos: { x: number; z: number }, axis: "x" | "z", delta: number, colliders: Rect[]): number {
  const moved = { ...pos, [axis]: pos[axis] + delta };
  return isBlocked(moved, colliders) ? pos[axis] : moved[axis];
}

/** True if a body standing at `p` would touch a wall or furniture. */
export function isBlocked(p: { x: number; z: number }, colliders: Rect[]): boolean {
  return colliders.some((box) => hits(p, box));
}

function hits(p: { x: number; z: number }, b: Rect): boolean {
  const r = PLAYER_RADIUS;
  return p.x > b.x - r && p.x < b.x + b.ancho + r && p.z > b.z - r && p.z < b.z + b.fondo + r;
}

/**
 * Validates a raw `mover` message. Server-side on purpose: a tampered phone could
 * send anything, so only a clamped direction and a finite angle get through.
 * @returns null if the message is malformed (ignored, not an error to the player).
 */
export function parseMove(raw: unknown): (MoveIntent & { facing?: number }) | null {
  const msg = (raw ?? {}) as { dx?: unknown; dz?: unknown; facing?: unknown };
  const dx = Number(msg.dx);
  const dz = Number(msg.dz);
  if (!Number.isFinite(dx) || !Number.isFinite(dz)) return null;
  const len = Math.hypot(dx, dz);
  const scale = len > 1 ? 1 / len : 1;
  const facing = Number(msg.facing);
  return {
    dx: dx * scale,
    dz: dz * scale,
    facing: Number.isFinite(facing) ? Math.atan2(Math.sin(facing), Math.cos(facing)) : undefined,
  };
}
