import type { CharacterInfo, PlayerView } from "./types.ts";

// Used before the plan (with the catalog) arrives, or for a player without a character.
const NEUTRAL = "#9aa3a0";

/**
 * Character catalog for this page, filled once from the plan ("mapa").
 * Module-level on purpose: TV list, floor map and 3D bodies all read the same one.
 */
const byId = new Map<string, CharacterInfo>();

export function setCharacters(list: readonly CharacterInfo[] | undefined): void {
  // An older server sends no catalog: everyone stays neutral instead of crashing.
  for (const c of list ?? []) byId.set(c.id, c);
}

export function characterOf(player: Pick<PlayerView, "character"> | undefined): CharacterInfo | undefined {
  return player ? byId.get(player.character) : undefined;
}

export function characterColor(player: Pick<PlayerView, "character"> | undefined): string {
  return characterOf(player)?.color ?? NEUTRAL;
}

/** "Ana · Médium", or just the name when there's no character. */
export function nameWithTrade(player: Pick<PlayerView, "name" | "character">): string {
  const trade = characterOf(player)?.oficio;
  return trade ? `${player.name} · ${trade}` : player.name;
}
