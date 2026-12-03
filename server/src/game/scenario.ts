import mansionPrueba from "../data/mansion-prueba.json" with { type: "json" };
import { footprint, rectAround, rectInside, rectsOverlap, sharedWall, type Rect } from "./scenarioGeometry.ts";
import { AMBIENCE_TYPES, SCARE_TYPES, type AmbienceType, type ScareType } from "./scares.ts";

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
  /**
   * Hidden items, handed out in this order (one per search). Fixed per piece, not per room:
   * story clues must be exactly where the capsule says (decided 2026-12-01). Omitted = empty.
   * SECRET: never send this to clients (see mapPayload).
   */
  objetos?: string[];
}

/**
 * Set dressing: makes rooms look lived-in without adding search spots (searchable
 * things stay in `muebles`, so players learn "furniture = search, decor = scenery").
 * (x, z) local to its room, like furniture.
 */
export interface DecorDef {
  modelo: string;
  x: number;
  z: number;
  giro: number;
  /** Height of the model's base: 0 = floor; e.g. 0.78 = on a table, 1.4 = hung on a wall. */
  y?: number;
  /** Blocks players. Default: solid on the floor, not when raised (on tables/walls nothing walks there). */
  solido?: boolean;
}

/**
 * Cloth curtain hung against a wall (fake window), animated on the client so rooms don't look
 * frozen. Visual only: not solid, not searchable. (x, z) = center local to the room, at the wall;
 * `giro` like models (0 = faces south, i.e. hung on the north wall); `ancho` in meters.
 */
export interface CurtainDef {
  x: number;
  z: number;
  giro: number;
  ancho: number;
}

/** Textured floor patch (rug). Visual only: players walk over it. (x, z) = center, local to the room. */
export interface RugDef {
  x: number;
  z: number;
  ancho: number;
  fondo: number;
  textura: string;
}

/** Room as written in JSON. `piso`/`pared` = texture ids; omitted = house default (worn wood / wallpaper). */
interface ZoneFile {
  id: string;
  nombre: string;
  /** "el"/"la", so the narrator says "en el ático" and not "en Ático". Omitted for proper names. */
  articulo?: string;
  rect: Rect;
  piso?: string;
  pared?: string;
  /** Looping sound bed of the room; omitted = "casa" (plain creaky house). */
  ambiente?: AmbienceType;
  /** What the TV narrator says when someone opens this room for the first time. PUBLIC: no loot, no secrets. */
  locucion?: string;
  /** Scares this room may play; omitted = any. E.g. no "portazo" in a room with no doors nearby. */
  sustos?: ScareType[];
  muebles: FurnitureDef[];
  decoracion?: DecorDef[];
  alfombras?: RugDef[];
  cortinas?: CurtainDef[];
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
  checkSounds(file.zonas, errors);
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

/** JSON is typed loosely: a typo like "vientos" would silently play nothing, so fail on load. */
function checkSounds(zonas: ZoneFile[], errors: string[]): void {
  const ambiences: readonly string[] = AMBIENCE_TYPES;
  const scares: readonly string[] = SCARE_TYPES;
  for (const z of zonas) {
    if (z.ambiente !== undefined && !ambiences.includes(z.ambiente)) errors.push(`"${z.id}" tiene ambiente desconocido "${z.ambiente}"`);
    for (const s of z.sustos ?? []) {
      if (!scares.includes(s)) errors.push(`"${z.id}" tiene susto desconocido "${s}"`);
    }
  }
}

/** True if the decor piece blocks movement (see DecorDef.solido for the default). */
export function isSolid(d: DecorDef): boolean {
  return d.solido ?? (d.y ?? 0) === 0;
}

/** Something with a footprint that players collide with: furniture or solid decor. */
interface SolidPiece {
  id: string;
  modelo: string;
  x: number;
  z: number;
  giro: number;
}

/** Furniture + solid decor of a room. Decor gets a generated id (only used in error messages). */
function solidsOf(zone: ZoneFile): SolidPiece[] {
  const decor = (zone.decoracion ?? [])
    .map((d, i) => ({ ...d, id: `${zone.id}/deco${i}:${d.modelo}` }))
    .filter(isSolid);
  return [...zone.muebles, ...decor];
}

/**
 * Checks every solid piece and returns its world footprint (id → rect) for the door/spawn checks.
 * Non-solid decor only needs a known model and its center inside the room (wall art may poke into the wall).
 */
function checkFurniture(file: ScenarioFile, errors: string[]): Map<string, Rect> {
  const footprints = new Map<string, Rect>();
  for (const zone of file.zonas) {
    for (const [i, d] of (zone.decoracion ?? []).entries()) {
      if (!file.modelos[d.modelo]) errors.push(`decoración ${zone.id}/${i} usa modelo desconocido "${d.modelo}"`);
      if (d.x < 0 || d.x > zone.rect.ancho || d.z < 0 || d.z > zone.rect.fondo) {
        errors.push(`decoración ${zone.id}/${i} (${d.modelo}) tiene el centro fuera del cuarto`);
      }
    }
    for (const r of zone.alfombras ?? []) {
      const rect = rectAround(zone.rect.x + r.x, zone.rect.z + r.z, r.ancho, r.fondo);
      if (!rectInside(rect, zone.rect)) errors.push(`alfombra ${r.textura} se sale de "${zone.id}"`);
    }
    (zone.cortinas ?? []).forEach((c, i) => {
      // Center inside and positive width is enough: they hang flat on a wall, nothing collides.
      if (!(c.ancho > 0) || c.x < 0 || c.x > zone.rect.ancho || c.z < 0 || c.z > zone.rect.fondo) {
        errors.push(`cortina ${zone.id}/${i} fuera del cuarto o sin ancho`);
      }
    });
    const inRoom: { id: string; rect: Rect }[] = [];
    for (const f of solidsOf(zone)) {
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

/** World footprint of a piece of furniture (or decor) of a loaded (already validated) scenario. */
export function footprintOf(scenario: Scenario, zone: ZoneDef, f: { modelo: string; x: number; z: number; giro: number }): Rect {
  const model = scenario.modelos[f.modelo]; // Unknown models were rejected on load.
  return footprint(zone.rect, f.x, f.z, f.giro, model.ancho, model.fondo);
}

function neighborsOf(zoneId: string, doors: DoorDef[]): string[] {
  return doors.flatMap((d) => (d.entre[0] === zoneId ? [d.entre[1]] : d.entre[1] === zoneId ? [d.entre[0]] : []));
}
