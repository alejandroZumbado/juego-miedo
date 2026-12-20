// Plain-JSON mirrors of the server's PUBLIC schema (state.toJSON()).
// Keep in sync with server/src/state.ts.

export type Phase = "espera" | "explorando" | "perdida" | "ganada";

export interface PlayerView {
  name: string;
  /** Character id from MapPayload.personajes; "" = none. */
  character: string;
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

/** The ritual: symbols in the order to touch them; the first `done` already were. */
export interface RitualView {
  active: boolean;
  order: string[];
  done: number;
  round: number;
  /** Time to touch the current one. */
  seconds: number;
}

export interface MansionView {
  scenarioName: string;
  phase: Phase;
  round: number;
  secondsLeft: number;
  /** Height left of the candle, 0–100. The only clock there is. */
  candle: number;
  candleFast: boolean;
  monster: MonsterView;
  ritual: RitualView;
  players: Record<string, PlayerView>;
  zones: Record<string, ZoneView>;
  log: string[];
  /** Ids (see MapPayload.puertas) of doors still closed with a key. */
  lockedDoors: string[];
  /** The TV's choice: strangers can find this room in the list. */
  open: boolean;
}

/** Mirror of server PrivateUpdate: only ever sent to its owner. */
export interface PrivateUpdate {
  /** `texto`: what the item says when read (diary, letter). */
  inventario: { nombre: string; texto?: string }[];
  /** Furniture being searched right now (shown as progress in the 3D view, plan step 6). */
  registrando?: string;
  /** True if this phone steers the monster. */
  monstruo?: boolean;
  /** Ritual symbols only this phone has; empty outside the ritual. */
  simbolos: string[];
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
  alcancePuerta: number;
  alcanceDar: number;
  /** `piso`/`pared`: texture ids, absent = house default. `ambiente`: room sound bed. */
  zonas: { id: string; nombre: string; rect: RectView; piso?: string; pared?: string; ambiente: AmbienceType }[];
  /** `hoja`: only doors with a lock have one. */
  puertas: { id: string; entre: string[]; x: number; z: number; eje: "x" | "z"; hoja?: RectView }[];
  paredes: RectView[];
  muebles: { id: string; nombre: string; zona: string; archivo: string; x: number; z: number; giro: number; rect: RectView }[];
  /** Scenery only (not searchable). World coords; `y` = base height; `giro` in degrees. */
  decoracion: { archivo: string; x: number; z: number; y: number; giro: number }[];
  alfombras: { rect: RectView; textura: string }[];
  /** World coords of each curtain + its room (wind rooms sway more). */
  cortinas: { zona: string; x: number; z: number; giro: number; ancho: number }[];
  /** Who each player can be; PlayerView.character points here. */
  personajes: CharacterInfo[];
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

/** A playable character (server: game/characters.ts). Cosmetic for now. */
export interface CharacterInfo {
  id: string;
  oficio: string;
  /** CSS hex color, also used on the 3D body. */
  color: string;
  frase: string;
}

/** One player in the end-of-game reveal (server: game/chronicle.ts). */
export interface PlayerSummary {
  id: string;
  nombre: string;
  personaje: string;
  /** Items found while searching, in order. Secret during play, revealed now. */
  encontro: string[];
  registros: number;
  entregas: number;
  puertas: number;
  alcanzado: number;
  descubrio: number;
  /** Whole seconds steering the monster; 0 = never did. */
  monstruo: number;
  titulo?: string;
}

/** Message "resumen": sent when a game ends (and again after a reload). */
export interface GameSummary {
  resultado: "ganada" | "perdida";
  minutos: number;
  jugadores: PlayerSummary[];
}
