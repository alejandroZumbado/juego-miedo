import { byId, el } from "../shared/dom.ts";
import { characterOf } from "../shared/characters.ts";
import { deedLines, durationLine, foundLine, monsterLine, monsterTimeLine, resultHeadline } from "../shared/summaryText.ts";
import type { GameSummary, PlayerSummary } from "../shared/types.ts";

/**
 * The end-of-game reveal on the TV: one enamel plate per player (like the bells on the board),
 * with what they secretly found and did. It stays up until "Jugar otra vez".
 */
export class Reveal {
  private readonly root = byId("reveal");
  private summary: GameSummary | null = null;

  show(summary: GameSummary): void {
    this.summary = summary;
    byId("reveal-title").textContent = resultHeadline(summary);
    byId("reveal-time").textContent = durationLine(summary);
    byId("reveal-monster").textContent = monsterLine(summary);
    byId("reveal-plates").replaceChildren(...summary.jugadores.map((p, i) => plate(p, i)));
  }

  /** Visible only once the game is over AND the summary arrived (it can come after the phase). */
  sync(phase: string): void {
    const over = phase === "ganada" || phase === "perdida";
    // Cleared only in the lobby (rematch): the summary is broadcast at once, while the phase
    // change rides the next state patch, so it usually lands while the phase still says "explorando".
    if (phase === "espera") this.summary = null;
    this.root.hidden = !over || !this.summary;
  }
}

function plate(p: PlayerSummary, index: number): HTMLLIElement {
  const character = characterOf({ character: p.personaje });
  const item = el("li", "", "plate-card");
  item.style.setProperty("--character", character?.color ?? "var(--muted)");
  // Staggered reveal, one plate after another (CSS animation-delay reads this).
  item.style.setProperty("--i", String(index));

  const head = el("p", "", "plate-head");
  head.append(el("strong", p.nombre), el("span", character?.oficio ?? ""));
  item.append(head);
  if (p.titulo) item.append(el("p", p.titulo, "plate-title"));
  const monster = monsterTimeLine(p);
  if (monster) item.append(el("p", monster, "plate-monster"));
  item.append(el("p", foundLine(p), "plate-found"));
  const deeds = el("ul", "", "plate-deeds");
  deeds.append(...deedLines(p).map((line) => el("li", line)));
  if (deeds.childElementCount > 0) item.append(deeds);
  return item;
}
