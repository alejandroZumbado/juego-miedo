import { isOffensive } from "./offensiveNames.ts";

const MAX_NAME_LENGTH = 16;
const NEUTRAL_NAME = "Huésped";

/**
 * Name as everyone will see it, including strangers in the list of open rooms.
 * Keeps letters of any language, digits and a little punctuation: invisible or direction-changing
 * characters could fake someone else's name, and piles of accents spill over the other rows.
 * An offensive name becomes a neutral one instead of an error: no accusing a wrongly blocked person,
 * and no hints for whoever keeps trying.
 * @param taken names already in the room, so two neutral ones can be told apart.
 * @returns "" if nothing usable is left.
 */
export function cleanPlayerName(raw: unknown, taken: readonly string[] = []): string {
  if (typeof raw !== "string") return "";
  // Nobody types more than this: don't run the patterns over a huge text from a tampered phone.
  const typed = raw.slice(0, 200);
  const clean = typed
    .normalize("NFKC")
    .replace(/\s+/gu, " ")
    .replace(/[^\p{L}\p{M}\p{N} .,'’_-]/gu, "")
    .replace(/(\p{M}{2})\p{M}+/gu, "$1")
    .trim();
  // By character, not by UTF-16 unit: slicing could leave half a letter.
  const short = [...clean].slice(0, MAX_NAME_LENGTH).join("").trim();
  if (!/[\p{L}\p{N}]/u.test(short)) return "";
  // Both: cleaning drops "@" and "$" (they stand for letters), but also joins what was split by invisible characters.
  return isOffensive(typed) || isOffensive(short) ? neutralName(taken) : short;
}

function neutralName(taken: readonly string[]): string {
  if (!taken.includes(NEUTRAL_NAME)) return NEUTRAL_NAME;
  let n = 2;
  while (taken.includes(`${NEUTRAL_NAME} ${n}`)) n++;
  return `${NEUTRAL_NAME} ${n}`;
}
