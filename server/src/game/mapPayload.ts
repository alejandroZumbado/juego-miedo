import { DOOR_WIDTH, PLAYER_RADIUS, footprintOf, type Scenario } from "./scenario.ts";
import { WALL_THICKNESS, buildWalls } from "./movement.ts";
import { DOOR_REACH, doorId, type LockedDoor } from "./doors.ts";
import { GIVE_REACH } from "./give.ts";
import { SEARCH_RANGE, SEARCH_SECONDS } from "./search.ts";
import { rectAround, type Rect } from "./scenarioGeometry.ts";
import type { AmbienceType } from "./scares.ts";
import { CHARACTERS, type Character } from "./characters.ts";

const DEFAULT_AMBIENCE: AmbienceType = "casa";

/**
 * Static floor plan sent once per client (message "mapa"), so phone and TV draw
 * exactly what the server collides against. PUBLIC by design: loot
 * (furniture `objetos`) and anything secret must never be added here.
 */
export interface MapPayload {
  puertaAncho: number;
  paredGrosor: number;
  jugadorRadio: number;
  // Search rules travel with the plan so the phone shows "Registrar" exactly when the server accepts it.
  alcanceRegistro: number;
  segundosRegistro: number;
  alcancePuerta: number;
  alcanceDar: number;
  /** `piso`/`pared`: texture ids, absent = house default. `ambiente`: room sound bed (always set). */
  zonas: { id: string; nombre: string; rect: Rect; piso?: string; pared?: string; ambiente: AmbienceType }[];
  /** `hoja`: only doors with a lock have one; `lockedDoors` in the public state says if it's still closed. */
  puertas: { id: string; entre: string[]; x: number; z: number; eje: "x" | "z"; hoja?: Rect }[];
  paredes: Rect[];
  /** World coords: (x, z) = center; `rect` = collision footprint already rotated. */
  muebles: { id: string; nombre: string; zona: string; archivo: string; x: number; z: number; giro: number; rect: Rect }[];
  /** Scenery only (not searchable). World coords; `y` = base height; `giro` in degrees (any angle). */
  decoracion: { archivo: string; x: number; z: number; y: number; giro: number }[];
  /** World-space rect of each rug + its texture id. */
  alfombras: { rect: Rect; textura: string }[];
  /** World coords of each curtain + the room it's in (wind rooms sway more). */
  cortinas: { zona: string; x: number; z: number; giro: number; ancho: number }[];
  /** Character catalog: sent once here instead of synced, it never changes. */
  personajes: readonly Character[];
}

/** Built once per room: the plan never changes during a game. */
export function buildMapPayload(scenario: Scenario, locked: readonly LockedDoor[]): MapPayload {
  return {
    puertaAncho: DOOR_WIDTH,
    paredGrosor: WALL_THICKNESS,
    jugadorRadio: PLAYER_RADIUS,
    alcanceRegistro: SEARCH_RANGE,
    segundosRegistro: SEARCH_SECONDS,
    alcancePuerta: DOOR_REACH,
    alcanceDar: GIVE_REACH,
    // Explicit picks (not spreads) so new secret fields in ZoneDef can't leak by accident.
    zonas: scenario.zonas.map((z) => ({
      id: z.id,
      nombre: z.nombre,
      rect: z.rect,
      piso: z.piso,
      pared: z.pared,
      // `sustos` stays server-side: knowing a room's scare list would spoil what can happen there.
      ambiente: z.ambiente ?? DEFAULT_AMBIENCE,
    })),
    puertas: scenario.puertas.map((d) => {
      const id = doorId(d.entre);
      return { id, entre: d.entre, x: d.x, z: d.z, eje: d.eje, hoja: locked.find((l) => l.id === id)?.hoja };
    }),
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
    decoracion: scenario.zonas.flatMap((zone) =>
      (zone.decoracion ?? []).map((d) => ({
        archivo: scenario.modelos[d.modelo].archivo,
        x: zone.rect.x + d.x,
        z: zone.rect.z + d.z,
        y: d.y ?? 0,
        giro: d.giro,
      })),
    ),
    alfombras: scenario.zonas.flatMap((zone) =>
      (zone.alfombras ?? []).map((r) => ({
        rect: rectAround(zone.rect.x + r.x, zone.rect.z + r.z, r.ancho, r.fondo),
        textura: r.textura,
      })),
    ),
    cortinas: scenario.zonas.flatMap((zone) =>
      (zone.cortinas ?? []).map((c) => ({ zona: zone.id, x: zone.rect.x + c.x, z: zone.rect.z + c.z, giro: c.giro, ancho: c.ancho })),
    ),
    personajes: CHARACTERS,
  };
}
