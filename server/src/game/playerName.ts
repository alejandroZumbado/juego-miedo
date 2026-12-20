const MAX_NAME_LENGTH = 16;

/**
 * Name as everyone will see it, including strangers in the list of open rooms.
 * Keeps letters of any language, digits and a little punctuation: invisible or direction-changing
 * characters could fake someone else's name, and piles of accents spill over the other rows.
 * @returns "" if nothing usable is left.
 */
export function cleanPlayerName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const clean = raw
    // Nobody types more than this: don't run the patterns over a huge text from a tampered phone.
    .slice(0, 200)
    .normalize("NFKC")
    .replace(/\s+/gu, " ")
    .replace(/[^\p{L}\p{M}\p{N} .,'’_-]/gu, "")
    .replace(/(\p{M}{2})\p{M}+/gu, "$1")
    .trim();
  // By character, not by UTF-16 unit: slicing could leave half a letter.
  const short = [...clean].slice(0, MAX_NAME_LENGTH).join("").trim();
  return /[\p{L}\p{N}]/u.test(short) ? short : "";
}
