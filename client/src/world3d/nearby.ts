import type { MansionView, MapPayload, RectView } from "../shared/types.ts";

type Furniture = MapPayload["muebles"][number];

/**
 * Closest furniture in your room within the server's search range.
 * MIRROR of server/src/game/search.ts `nearestSpot` (same rule, range comes from the map):
 * if they disagree, the button shows but the server answers "No hay nada que registrar cerca".
 */
export function nearestFurniture(map: MapPayload, zone: string, x: number, z: number): Furniture | null {
  let best: Furniture | null = null;
  let bestDist = map.alcanceRegistro;
  for (const f of map.muebles) {
    if (f.zona !== zone) continue;
    const d = distanceToRect(x, z, f.rect);
    if (d <= bestDist) {
      best = f;
      bestDist = d;
    }
  }
  return best;
}

/** Locked door in reach. MIRROR of server/src/game/doors.ts `nearestLockedDoor`, for the same reason. */
export function lockedDoorNearby(map: MapPayload, locked: readonly string[], zone: string, x: number, z: number): boolean {
  return map.puertas.some(
    (d) => d.hoja && locked.includes(d.id) && d.entre.includes(zone) && distanceToRect(x, z, d.hoja) <= map.alcancePuerta,
  );
}

/** Ids of players you can hand something to. MIRROR of server/src/game/give.ts `canReach`, for the same reason. */
export function playersInReach(map: MapPayload, players: MansionView["players"], myId: string): string[] {
  const me = players[myId];
  if (!me) return [];
  return Object.keys(players).filter((id) => {
    const p = players[id];
    return id !== myId && p.connected && p.zone === me.zone && Math.hypot(p.x - me.x, p.z - me.z) <= map.alcanceDar;
  });
}

function distanceToRect(x: number, z: number, r: RectView): number {
  return Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.ancho)), Math.max(r.z - z, 0, z - (r.z + r.fondo)));
}
