import mansionPrueba from "../data/mansion-prueba.json" with { type: "json" };
import { footprint, rectAround, rectInside, rectsOverlap, sharedWall, type Rect } from "./scenarioGeometry.ts";

/** Door opening width in meters. Same value the wall generator will cut out. */
export const DOOR_WIDTH = 1.2;
// Free space required on each side of a door so furniture never blocks a passage.
const DOOR_CLEARANCE = 0.8;
// Wall left on each side of a door, so the opening never eats a room corner.
const DOOR_MIN_JAMB = 0.2;
/** Player collision radius (same as client/src/proto/player.ts). Here, not in movement.ts, because the spawn check needs it. */
export const PLAYER_RADIUS = 0.3;
// Players spawn on a ring around the start room's center so the TV shows separate dots, not one blob.
const SPAWN_RING = 0.8;
const SPAWN_SLOTS = 10;

/** 3D model catalog entry: real footprint (meters) measured from the GLB. */
export interface ModelDef {
  archivo: string;
  ancho: number;
  fondo: number;
}

/** Furniture as written in JSON: (x, z) = center, local to its room; `giro` in degrees. */
export interface FurnitureDef {
  id: string;
  nombre: string;
  modelo: string;
  x: number;
  z: number;
  giro: number;
}

/** Room as written in JSON. */
interface ZoneFile {
  id: string;
  nombre: string;
  rect: Rect;
  objetos: string[];
  muebles: FurnitureDef[];
}

/** Scenario JSON shape: doors only name the two rooms; geometry is derived on load. */
interface ScenarioFile {
  id: string;
  nombre: string;
  inicio: string;
  modelos: Record<string, ModelDef>;
  zonas: ZoneFile[];
  // string[] (not a tuple) because JSON imports type arrays loosely; length checked on load.
  puertas: { entre: string[] }[];
}

/** Loaded room. `vecinas` is derived from doors (kept while turn-based code still uses it). */
export interface ZoneDef extends ZoneFile {
  vecinas: string[];
}

/** Loaded door: centered on the shared wall; (x, z) world center, `eje` = axis the wall runs along. */
export interface DoorDef {
  entre: [string, string];
  x: number;
  z: number;
  eje: "x" | "z";
}

/** Data-driven scenario: stories live in JSON so new ones need no code changes. */
export interface Scenario {
  id: string;
  nombre: string;
  inicio: string;
  modelos: Record<string, ModelDef>;
  zonas: ZoneDef[];
  puertas: DoorDef[];
}

/**
 * Loads the scenario and validates its floor plan, so a bad JSON fails at room
 * creation (with every problem listed) instead of mid-game.
 * @throws Error listing unknown references, overlapping rooms/furniture,
 *   furniture outside its room or blocking a door, and doors between non-adjacent rooms.
 */
export function loadScenario(): Scenario {
  return buildScenario(mansionPrueba as ScenarioFile);
}

/** Validates raw data and derives door geometry + neighbors. Exported for future scenarios/tests. */
export function buildScenario(file: ScenarioFile): Scenario {
  const errors: string[] = [];
  const byId = new Map(file.zonas.map((z) => [z.id, z]));

  if (byId.size !== file.zonas.length) errors.push("hay ids de zona repetidos");
  if (!byId.has(file.inicio)) errors.push(`zona de inicio desconocida "${file.inicio}"`);
  checkRooms(file.zonas, errors);
  const footprints = checkFurniture(file, errors);
  const puertas = buildDoors(file, byId, errors);
  checkDoorsClear(puertas, footprints, errors);
  checkSpawnClear(byId.get(file.inicio), footprints, errors);

  if (errors.length > 0) {
    throw new Error(`Escenario ${file.id} inválido:\n- ${errors.join("\n- ")}`);
  }
  const zonas = file.zonas.map((z) => ({ ...z, vecinas: neighborsOf(z.id, puertas) }));
  return { id: file.id, nombre: file.nombre, inicio: file.inicio, modelos: file.modelos, zonas, puertas };
}

function checkRooms(zonas: ZoneFile[], errors: string[]): void {
  for (const z of zonas) {
    if (!(z.rect.ancho > 0 && z.rect.fondo > 0)) errors.push(`"${z.id}" tiene tamaño no positivo`);
  }
  for (let i = 0; i < zonas.length; i++) {
    for (let j = i + 1; j < zonas.length; j++) {
      if (rectsOverlap(zonas[i].rect, zonas[j].rect)) errors.push(`"${zonas[i].id}" se solapa con "${zonas[j].id}"`);
    }
  }
}

/** Checks each piece and returns its world footprint (id → rect) for the door check. */
function checkFurniture(file: ScenarioFile, errors: string[]): Map<string, Rect> {
  const footprints = new Map<string, Rect>();
  for (const zone of file.zonas) {
    const inRoom: { id: string; rect: Rect }[] = [];
    for (const f of zone.muebles) {
      const model = file.modelos[f.modelo];
      if (!model) {
        errors.push(`mueble "${f.id}" usa modelo desconocido "${f.modelo}"`);
        continue;
      }
      if (footprints.has(f.id)) errors.push(`mueble "${f.id}" repetido`);
      // Non-right angles would need oriented-box collision; not worth it for a top-down house.
      if (![0, 90, 180, 270].includes(f.giro)) errors.push(`mueble "${f.id}": giro ${f.giro} no es 0/90/180/270`);
      const rect = footprint(zone.rect, f.x, f.z, f.giro, model.ancho, model.fondo);
      if (!rectInside(rect, zone.rect)) errors.push(`mueble "${f.id}" se sale de "${zone.id}"`);
      for (const other of inRoom) {
        if (rectsOverlap(rect, other.rect)) errors.push(`mueble "${f.id}" se solapa con "${other.id}"`);
      }
      inRoom.push({ id: f.id, rect });
      footprints.set(f.id, rect);
    }
  }
  return footprints;
}

/** Places each door at the middle of the wall its two rooms share. */
function buildDoors(file: ScenarioFile, byId: Map<string, ZoneFile>, errors: string[]): DoorDef[] {
  const doors: DoorDef[] = [];
  const seen = new Set<string>();
  for (const { entre } of file.puertas) {
    const [a, b] = entre;
    const label = `puerta ${entre.join("↔")}`;
    const za = byId.get(a);
    const zb = byId.get(b);
    if (entre.length !== 2 || !za || !zb || a === b) {
      errors.push(`${label}: zona desconocida o repetida`);
      continue;
    }
    const key = [a, b].sort().join("|");
    if (seen.has(key)) errors.push(`${label} repetida`);
    seen.add(key);

    const wall = sharedWall(za.rect, zb.rect);
    if (!wall) {
      errors.push(`${label}: los cuartos no comparten pared`);
      continue;
    }
    if (wall.hasta - wall.desde < DOOR_WIDTH + 2 * DOOR_MIN_JAMB) {
      errors.push(`${label}: pared compartida muy corta para una puerta`);
      continue;
    }
    const mid = (wall.desde + wall.hasta) / 2;
    doors.push(
      wall.eje === "x"
        ? { entre: [a, b], x: mid, z: wall.linea, eje: "x" }
        : { entre: [a, b], x: wall.linea, z: mid, eje: "z" },
    );
  }
  return doors;
}

function checkDoorsClear(doors: DoorDef[], footprints: Map<string, Rect>, errors: string[]): void {
  for (const door of doors) {
    const clear =
      door.eje === "x"
        ? rectAround(door.x, door.z, DOOR_WIDTH, 2 * DOOR_CLEARANCE)
        : rectAround(door.x, door.z, 2 * DOOR_CLEARANCE, DOOR_WIDTH);
    for (const [id, rect] of footprints) {
      if (rectsOverlap(clear, rect)) errors.push(`mueble "${id}" bloquea la puerta ${door.entre.join("↔")}`);
    }
  }
}

/** Nobody may spawn inside furniture: the whole spawn ring (plus body radius) must be free. */
function checkSpawnClear(start: ZoneFile | undefined, footprints: Map<string, Rect>, errors: string[]): void {
  if (!start) return; // Unknown start zone is already reported.
  const size = 2 * (SPAWN_RING + PLAYER_RADIUS);
  const area = rectAround(start.rect.x + start.rect.ancho / 2, start.rect.z + start.rect.fondo / 2, size, size);
  if (!rectInside(area, start.rect)) errors.push(`"${start.id}" es muy chico para la zona de aparición`);
  for (const [id, rect] of footprints) {
    if (rectsOverlap(area, rect)) errors.push(`mueble "${id}" ocupa la zona de aparición de "${start.id}"`);
  }
}

/** Room containing the point (edges count, so a player standing in a doorway belongs to one of the two). */
export function zoneAt(scenario: Scenario, x: number, z: number): ZoneDef | undefined {
  return scenario.zonas.find(
    ({ rect: r }) => x >= r.x && x <= r.x + r.ancho && z >= r.z && z <= r.z + r.fondo,
  );
}

/** Spawn position for the n-th player joining, on a ring around the start room's center. */
export function spawnPoint(scenario: Scenario, slot: number): { x: number; z: number } {
  const start = scenario.zonas.find((z) => z.id === scenario.inicio)!; // Validated on load.
  const angle = ((slot % SPAWN_SLOTS) / SPAWN_SLOTS) * 2 * Math.PI;
  return {
    x: start.rect.x + start.rect.ancho / 2 + SPAWN_RING * Math.sin(angle),
    z: start.rect.z + start.rect.fondo / 2 + SPAWN_RING * Math.cos(angle),
  };
}

/** World footprint of a piece of furniture of a loaded (already validated) scenario. */
export function footprintOf(scenario: Scenario, zone: ZoneDef, f: FurnitureDef): Rect {
  const model = scenario.modelos[f.modelo]; // Unknown models were rejected on load.
  return footprint(zone.rect, f.x, f.z, f.giro, model.ancho, model.fondo);
}

function neighborsOf(zoneId: string, doors: DoorDef[]): string[] {
  return doors.flatMap((d) => (d.entre[0] === zoneId ? [d.entre[1]] : d.entre[1] === zoneId ? [d.entre[0]] : []));
}
