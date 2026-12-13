import { byId, el } from "../shared/dom.ts";
import { deedLines, foundLine, monsterLine, monsterTimeLine } from "../shared/summaryText.ts";
import type { GameSummary } from "../shared/types.ts";

/** End of game on the phone: only your own night. Everyone else's is on the TV, so the table looks there. */
export class MySummary {
  private readonly root = byId("night");
  private ready = false;

  constructor(private readonly mySessionId: string) {}

  show(summary: GameSummary): void {
    const mine = summary.jugadores.find((p) => p.id === this.mySessionId);
    this.ready = mine !== undefined;
    if (!mine) return;
    byId("night-title").textContent = mine.titulo ?? "Tu noche";
    // Their own line already says it when they were the monster.
    const culprit = mine.monstruo > 0 ? "" : monsterLine(summary);
    const lines = [monsterTimeLine(mine, true), foundLine(mine, true), ...deedLines(mine), culprit];
    byId("night-lines").replaceChildren(...lines.filter(Boolean).map((line) => el("li", line)));
  }

  sync(phase: string): void {
    // Only the lobby clears it: the summary usually lands before the phase changes (see tv/reveal.ts).
    if (phase === "espera") this.ready = false;
    this.root.hidden = !this.ready || (phase !== "ganada" && phase !== "perdida");
  }
}
