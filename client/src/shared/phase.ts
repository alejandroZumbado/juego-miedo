import type { MansionView } from "./types.ts";

/** Status line on the phone. Empty while exploring: nothing to explain, and it would cover the 3D view. */
export function phaseLabel(view: MansionView): string {
  switch (view.phase) {
    case "espera":
      return "La partida empieza desde la TV.";
    case "explorando":
      return "";
    case "perdida":
      return "La vela se apagó. La casa gana.";
    case "ganada":
      return "El ritual funcionó. Ganaron.";
  }
}
