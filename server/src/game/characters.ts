/**
 * Playable characters: who each player is in the story. PUBLIC on purpose (the TV shows
 * "Ana · Médium"): a character is a costume, never a secret. Secret roles (traitor) live elsewhere.
 *
 * Cosmetic only for now (proposal 2026-12-11, docs/PROPUESTA-JUEGO-COMPLETO.md): no abilities
 * until the first playtest, so balance doesn't depend on who picked what.
 * Trades are gender-invariable in Spanish on purpose: the player's own name says who they are.
 */
export interface Character {
  id: string;
  oficio: string;
  /** Accent on the body and the TV list; distinct hues readable on the dark house. */
  color: string;
  /** One line for the phone's card: who they are and why they came. */
  frase: string;
}

export const CHARACTERS: readonly Character[] = [
  { id: "medium", oficio: "Médium", color: "#c77dff", frase: "Oye a los muertos. Ojalá esta noche no le contesten." },
  { id: "periodista", oficio: "Periodista", color: "#6d9dc5", frase: "Vino por una historia. Puede que sea la última que escriba." },
  { id: "forense", oficio: "Forense", color: "#e07a5f", frase: "Ha visto muchos cadáveres. Ninguno se levantó… hasta ahora." },
  { id: "detective", oficio: "Detective", color: "#f2cc8f", frase: "Busca a la familia que vivía aquí. Nadie la vio salir." },
  { id: "electricista", oficio: "Electricista", color: "#90be6d", frase: "La llamaron por un apagón. Las luces se encienden solas." },
  { id: "guia", oficio: "Guía", color: "#4cc9f0", frase: "Enseñaba la casa a turistas. Nunca abrió el sótano." },
  { id: "pianista", oficio: "Pianista", color: "#ff8fab", frase: "El piano del salón suena de noche. Vino a ver quién toca." },
  { id: "policia", oficio: "Policía", color: "#d9d9d9", frase: "Le tocó la guardia de la mansión. Nadie quiere esa guardia." },
  { id: "estudiante", oficio: "Estudiante", color: "#81b29a", frase: "Apostó que aguantaba una noche aquí. Ya se arrepiente." },
  { id: "psiquiatra", oficio: "Psiquiatra", color: "#ff7b39", frase: "Su paciente dibujaba esta casa. Una y otra vez." },
];
// One per seat (story.ts MAX_PLAYERS = 10): nobody ever ends up without a character.

/** First character nobody has, or "" when there are more players than characters. */
export function firstFreeCharacter(taken: ReadonlySet<string>): string {
  return CHARACTERS.find((c) => !taken.has(c.id))?.id ?? "";
}

/** Narrows an untrusted phone message to a known character id. */
export function parseCharacterId(raw: unknown): string | null {
  return typeof raw === "string" && CHARACTERS.some((c) => c.id === raw) ? raw : null;
}
