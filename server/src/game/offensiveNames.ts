// Same rule and words in all of Drixwave's games: change them there too (the "_casos" are checked by probar:lista).
import blocked from "../data/nombres-bloqueados.json" with { type: "json" };

const LOOKALIKES: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

const WORDS = new Set(blocked.palabras.map(normalize));
const FRAGMENTS = blocked.fragmentos.map(normalize);
const SHORT_FRAGMENTS = FRAGMENTS.map(squeeze);

/** Whole words for short insults (they live inside normal names: Mariano, Peacock); fragments anywhere. */
export function isOffensive(name: string): boolean {
  const words = normalize(name).match(/[a-z]+/g) ?? [];
  const letters = words.join("");
  const squeezed = squeeze(letters);
  return (
    words.some((word) => [word, word.replace(/s$/, ""), word.replace(/es$/, "")].some((form) => WORDS.has(form))) ||
    FRAGMENTS.some((fragment) => letters.includes(fragment)) ||
    SHORT_FRAGMENTS.some((fragment) => squeezed.includes(fragment))
  );
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .replace(/[013457@$]/g, (char) => LOOKALIKES[char]);
}

/** "fuuuck" → "fuck". */
function squeeze(text: string): string {
  return text.replace(/(.)\1+/g, "$1");
}
