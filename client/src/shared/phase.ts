import type { MansionView } from "./types.ts";

/** One status line for the round, shared by phone and TV so both say the same thing. */
export function phaseLabel(view: MansionView): string {
  switch (view.phase) {
    case "espera":
      return "Esperando a que la pantalla principal empiece la partida…";
    case "eligiendo":
      return `Ronda ${view.round} · elige en secreto · ${view.secondsLeft} s`;
    case "resolviendo":
      return `Ronda ${view.round} · pasa lo que tenía que pasar…`;
  }
}
