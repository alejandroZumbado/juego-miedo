import { byId, el } from "../shared/dom.ts";
import type { ListStatus, OpenHouse, OpenHouses } from "../shared/openHouses.ts";

const STATUS_TEXT: Record<Exclude<ListStatus, "lista">, string> = {
  buscando: "Buscando casas abiertas…",
  despertando: "El servidor duerme cuando nadie juega. Lo estamos despertando; suele tardar medio minuto.",
  sinInternet: "No tienes internet. La lista vuelve sola cuando te conectes.",
  sinServidor: "El servidor no responde. Toca Actualizar para intentarlo otra vez.",
};

/** Fullest first: the one closest to starting. */
export function byMostPlayers(houses: readonly OpenHouse[]): OpenHouse[] {
  return [...houses].sort((a, b) => b.jugadores - a.jugadores);
}

/** The board of open houses on the entry screen: one bell and plate per room you can walk into. */
export class HouseBoard {
  private readonly rows = new Map<string, HTMLLIElement>();
  private readonly playNow = byId<HTMLButtonElement>("play-now");

  /** @param enter picked a house. @param playNow "Jugar ya". */
  constructor(
    private readonly source: () => OpenHouses,
    private readonly enter: (house: OpenHouse) => void,
    playNow: () => void,
  ) {
    byId("houses-refresh").addEventListener("click", () => this.source().refresh());
    this.playNow.addEventListener("click", playNow);
    byId("tv-url").textContent = `${location.host}/tv.html`;
  }

  render(): void {
    const { status, houses } = this.source();
    byId("houses-status").textContent = status === "lista" ? "" : STATUS_TEXT[status];
    byId("houses-empty").hidden = status !== "lista" || houses.length > 0;
    this.playNow.hidden = houses.length === 0;
    this.renderRows(houses);
  }

  /** Keeps existing rows: rebuilding them would drop the focus and ring every bell on each change. */
  private renderRows(houses: readonly OpenHouse[]): void {
    const open = new Set(houses.map((h) => h.code));
    for (const [code, row] of this.rows) {
      if (open.has(code)) continue;
      row.remove();
      this.rows.delete(code);
    }
    for (const house of houses) {
      let row = this.rows.get(house.code);
      if (!row) {
        row = this.createRow(house.code);
        this.rows.set(house.code, row);
        byId("houses").append(row);
      }
      setText(row, ".house-name", house.anfitrion ? `Casa de ${house.anfitrion}` : "Casa sin estrenar");
      setText(row, ".house-count", `${house.jugadores} de ${house.maximo} dentro`);
    }
  }

  private createRow(code: string): HTMLLIElement {
    const row = el("li");
    const button = el("button", "", "house");
    button.type = "button";
    button.append(
      byId<HTMLTemplateElement>("bell-icon").content.cloneNode(true),
      el("span", "", "house-name plate"),
      el("span", "", "house-count"),
      el("span", "Entrar", "house-enter"),
    );
    button.addEventListener("click", () => {
      const house = this.source().houses.find((h) => h.code === code);
      if (house) this.enter(house);
    });
    row.append(button);
    return row;
  }
}

function setText(row: HTMLElement, selector: string, text: string): void {
  const node = row.querySelector(selector);
  if (node && node.textContent !== text) node.textContent = text;
}
