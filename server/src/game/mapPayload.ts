import { DOOR_WIDTH, PLAYER_RADIUS, footprintOf, type Scenario } from "./scenario.ts";
import { WALL_THICKNESS, buildWalls } from "./movement.ts";
import { SEARCH_RANGE, SEARCH_SECONDS } from "./search.ts";
import type { Rect } from "./scenarioGeometry.ts";

/**
 * Static floor plan sent once per client (message "mapa"), so phone and TV draw
 * exactly what the server collides against. PUBLIC by design: room loot
 * (`objetos`) and anything secret must never be added here.
 */
export interface MapPayload {
  puertaAncho: number;
  paredGrosor: number;
  jugadorRadio: number;
  // Search rules travel with the plan so the phone shows "Registrar" exactly when the server accepts it.
  alcanceRegistro: number;
  segundosRegistro: number;
  zonas: { id: string; nombre: string; rect: Rect }[];
  puertas: { entre: string[]; x: number; z: number; eje: "x" | "z" }[];
  paredes: Rect[];
  /** World coords: (x, z) = center; `rect` = collision footprint already rotated. */
  muebles: { id: string; nombre: string; zona: string; archivo: string; x: number; z: number; giro: number; rect: Rect }[];
}

/** Built once per room: the plan never changes during a game. */
export function buildMapPayload(scenario: Scenario): MapPayload {
  return {
    puertaAncho: DOOR_WIDTH,
    paredGrosor: WALL_THICKNESS,
    jugadorRadio: PLAYER_RADIUS,
    alcanceRegistro: SEARCH_RANGE,
    segundosRegistro: SEARCH_SECONDS,
    // Explicit picks (not spreads) so new secret fields in ZoneDef can't leak by accident.
    zonas: scenario.zonas.map((z) => ({ id: z.id, nombre: z.nombre, rect: z.rect })),
    puertas: scenario.puertas.map((d) => ({ entre: d.entre, x: d.x, z: d.z, eje: d.eje })),
    paredes: buildWalls(scenario),
    muebles: scenario.zonas.flatMap((zone) =>
      zone.muebles.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        zona: zone.id,
        archivo: scenario.modelos[f.modelo].archivo,
        x: zone.rect.x + f.x,
        z: zone.rect.z + f.z,
        giro: f.giro,
        rect: footprintOf(scenario, zone, f),
      })),
    ),
  };
}
