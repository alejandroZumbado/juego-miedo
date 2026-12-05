import { doorLeaf } from "./movement.ts";
import { distanceToRect } from "./search.ts";
import type { Scenario } from "./scenario.ts";
import type { Rect } from "./scenarioGeometry.ts";

/** Max gap (m) between the player's center and a locked door to try it. */
export const DOOR_REACH = 0.9;

/** A lock as written in the story: which door (its two rooms, any order) and the item that opens it. */
export interface LockDef {
  entre: string[];
  llave: string;
}

export interface LockedDoor {
  id: string;
  entre: [string, string];
  /** Solid while locked. */
  hoja: Rect;
  /** SECRET: the phone only learns whether it opened. */
  llave: string;
}

/** Name of a door in the public state and the floor plan. */
export function doorId(entre: readonly string[]): string {
  return [...entre].sort().join("-");
}

/** @throws Error if a lock names a door the mansion doesn't have. */
export function buildLockedDoors(scenario: Scenario, locks: readonly LockDef[]): LockedDoor[] {
  return locks.map(({ entre, llave }) => {
    const id = doorId(entre);
    const door = scenario.puertas.find((d) => doorId(d.entre) === id);
    if (!door) throw new Error(`Cerradura en una puerta que no existe: ${entre.join("↔")}`);
    return { id, entre: door.entre, hoja: doorLeaf(door), llave };
  });
}

/** Locked door within reach, from one of its two rooms (never through another room's wall). */
export function nearestLockedDoor(doors: readonly LockedDoor[], zone: string, x: number, z: number): LockedDoor | undefined {
  return doors.find((d) => d.entre.includes(zone) && distanceToRect(x, z, d.hoja) <= DOOR_REACH);
}
