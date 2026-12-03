/** Orders the server accepts (mirror of MONSTER_ORDERS in server/src/game/monster.ts). */
type MonsterOrder = "ia" | "traidor" | "fuera";

/**
 * Panel to try the monster by hand, only with `?herramientas` in the TV's address: players
 * must not see it in a real game. Stories will give the same orders from the server.
 */
export function setUpTools(panel: HTMLElement, order: (order: MonsterOrder) => void): void {
  if (!new URLSearchParams(location.search).has("herramientas")) return;
  panel.hidden = false;
  for (const button of panel.querySelectorAll<HTMLButtonElement>("button[data-order]")) {
    button.addEventListener("click", () => order(button.dataset.order as MonsterOrder));
  }
}
