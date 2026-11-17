import type { ZoneDef } from "./scenario.ts";

/** What a player secretly plans for the current round. */
export type PlannedAction =
  | { tipo: "mover"; zona: string }
  | { tipo: "buscar" }
  | { tipo: "esperar" };

export type ParseResult = { ok: true; action: PlannedAction } | { ok: false; error: string };

/**
 * Validates a raw client message against the player's current zone.
 * Server-side on purpose: a tampered phone could send anything.
 */
export function parseAction(raw: unknown, currentZone: ZoneDef | undefined): ParseResult {
  const msg = (raw ?? {}) as { tipo?: unknown; zona?: unknown };
  switch (msg.tipo) {
    case "buscar":
    case "esperar":
      return { ok: true, action: { tipo: msg.tipo } };
    case "mover":
      if (typeof msg.zona === "string" && currentZone?.vecinas.includes(msg.zona)) {
        return { ok: true, action: { tipo: "mover", zona: msg.zona } };
      }
      return { ok: false, error: "No puedes ir ahí desde aquí." };
    default:
      return { ok: false, error: "Acción desconocida." };
  }
}

/** Fisher–Yates shuffle: resolution order must not favor whoever joined first. */
export function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
