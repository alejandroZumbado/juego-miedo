// Plain-JSON mirrors of the server's PUBLIC schema (state.toJSON()).
// Keep in sync with server/src/state.ts.

export type Phase = "espera" | "eligiendo" | "resolviendo";

export interface PlayerView {
  name: string;
  zone: string;
  x: number;
  z: number;
  facing: number;
  sanity: number;
  connected: boolean;
  hasChosen: boolean;
}

export interface ZoneView {
  name: string;
  explored: boolean;
  neighbors: string[];
}

export interface MansionView {
  scenarioName: string;
  phase: Phase;
  round: number;
  secondsLeft: number;
  players: Record<string, PlayerView>;
  zones: Record<string, ZoneView>;
  log: string[];
}

/** Mirror of server PrivateUpdate: only ever sent to its owner. */
export interface PrivateUpdate {
  inventario: string[];
  eleccion?: string;
  aviso?: string;
}

/** Messages a phone may send for its secret plan (validated again on the server). */
export type ChoiceMessage = { tipo: "mover"; zona: string } | { tipo: "buscar" } | { tipo: "esperar" };
