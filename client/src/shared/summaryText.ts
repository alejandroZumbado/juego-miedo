import type { GameSummary, PlayerSummary } from "./types.ts";

/**
 * Shared by TV and phone so both tell the same story.
 * `own` = the phone talking to its player ("Encontraste…"); the TV talks about them ("Encontró…").
 */

export function resultHeadline(s: GameSummary): string {
  return s.resultado === "ganada" ? "El ritual se cumplió" : "La vela se apagó";
}

export function durationLine(s: GameSummary): string {
  return s.minutos === 1 ? "La noche duró 1 minuto." : `La noche duró ${s.minutos} minutos.`;
}

/** Who steered the monster, or that it acted alone. The one secret everyone waits for. */
export function monsterLine(s: GameSummary): string {
  const hands = s.jugadores.filter((p) => p.monstruo > 0).sort((a, b) => b.monstruo - a.monstruo);
  if (hands.length === 0) return "Nadie manejó al monstruo: la casa actuó sola.";
  return `Manejó al monstruo: ${listJoin(hands.map((p) => p.nombre))}.`;
}

export function foundLine(p: PlayerSummary, own = false): string {
  const verb = own ? "encontraste" : "encontró";
  return p.encontro.length ? `${own ? "Encontraste" : "Encontró"}: ${listJoin(p.encontro)}.` : `No ${verb} nada.`;
}

/** Only what they actually did: a list of zeros would bury the interesting lines. */
export function deedLines(p: PlayerSummary): string[] {
  const lines = [
    count(p.registros, "mueble registrado", "muebles registrados"),
    count(p.descubrio, "cuarto descubierto", "cuartos descubiertos"),
    count(p.puertas, "puerta abierta", "puertas abiertas"),
    count(p.entregas, "objeto entregado", "objetos entregados"),
    count(p.alcanzado, "vez en manos del monstruo", "veces en manos del monstruo"),
  ];
  return lines.filter(Boolean);
}

export function monsterTimeLine(p: PlayerSummary, own = false): string {
  if (p.monstruo <= 0) return "";
  const time = p.monstruo < 60 ? `${p.monstruo} s` : `${Math.round(p.monstruo / 60)} min`;
  return `${own ? "Manejaste" : "Manejó"} al monstruo ${time}`;
}

function count(n: number, one: string, many: string): string {
  return n === 0 ? "" : n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** "a", "a y b", "a, b y c". */
function listJoin(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`;
}
