import type { MapPayload } from "../shared/types.ts";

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
    const r = f.rect;
    const d = Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.ancho)), Math.max(r.z - z, 0, z - (r.z + r.fondo)));
    if (d <= bestDist) {
      best = f;
      bestDist = d;
    }
  }
  return best;
}
