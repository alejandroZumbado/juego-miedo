// Plain-JSON mirrors of the server's PUBLIC schema (state.toJSON()).
// Keep in sync with server/src/state.ts.

export type Phase = "espera" | "explorando";

export interface PlayerView {
  name: string;
  zone: string;
  x: number;
  z: number;
  facing: number;
  sanity: number;
  /** What they're visibly doing ("Registra el sofá"); "" = nothing special. */
  doing: string;
  connected: boolean;
  hasChosen: boolean;
}

export interface ZoneView {
  name: string;
  explored: boolean;
  neighbors: string[];
}

/** Where the monster is. Who steers it is never sent. */
export interface MonsterView {
  active: boolean;
  x: number;
  z: number;
  facing: number;
  zone: string;
}

export interface MansionView {
  scenarioName: string;
  phase: Phase;
  round: number;
  secondsLeft: number;
  /** Seconds since the game started. */
  elapsed: number;
  monster: MonsterView;
  players: Record<string, PlayerView>;
  zones: Record<string, ZoneView>;
  log: string[];
}

/** Mirror of server PrivateUpdate: only ever sent to its owner. */
export interface PrivateUpdate {
  inventario: string[];
  /** Furniture being searched right now (shown as progress in the 3D view, plan step 6). */
  registrando?: string;
  /** True if this phone steers the monster. */
  monstruo?: boolean;
  aviso?: string;
}

/** Stick input sent while moving (intent only; the server simulates and validates). facing in radians, 0 = +Z. */
export interface MoveMessage {
  dx: number;
  dz: number;
  facing: number;
}

/** Axis-aligned floor rectangle in meters; (x, z) = north-west corner. */
export interface RectView {
  x: number;
  z: number;
  ancho: number;
  fondo: number;
}

/**
 * Static floor plan, message "mapa" (mirror of server MapPayload). Sent after "listo";
 * it's exactly what the server collides against, so draw from it, never guess walls.
 */
export interface MapPayload {
  puertaAncho: number;
  paredGrosor: number;
  jugadorRadio: number;
  alcanceRegistro: number;
  segundosRegistro: number;
  /** `piso`/`pared`: texture ids, absent = house default. `ambiente`: room sound bed. */
  zonas: { id: string; nombre: string; rect: RectView; piso?: string; pared?: string; ambiente: AmbienceType }[];
  puertas: { entre: string[]; x: number; z: number; eje: "x" | "z" }[];
  paredes: RectView[];
  muebles: { id: string; nombre: string; zona: string; archivo: string; x: number; z: number; giro: number; rect: RectView }[];
  /** Scenery only (not searchable). World coords; `y` = base height; `giro` in degrees. */
  decoracion: { archivo: string; x: number; z: number; y: number; giro: number }[];
  alfombras: { rect: RectView; textura: string }[];
  /** World coords of each curtain + its room (wind rooms sway more). */
  cortinas: { zona: string; x: number; z: number; giro: number; ancho: number }[];
}

/** Mirror of server AMBIENCE_TYPES (game/scares.ts). */
export type AmbienceType = "casa" | "viento" | "goteo" | "reloj" | "cripta";

/** Mirror of server SCARE_TYPES (game/scares.ts). */
export type ScareType = "golpe" | "susurro" | "portazo" | "apagon" | "pasos";

/** Message "susto": only phones in that room get it. (x, z) = world point the scare comes from. */
export interface ScareEvent {
  tipo: ScareType;
  x: number;
  z: number;
}
