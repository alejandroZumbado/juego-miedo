import { byId, el } from "../shared/dom.ts";
import type { PrivateUpdate } from "../shared/types.ts";

type Item = PrivateUpdate["inventario"][number];

/** Someone close enough to receive an item. */
export interface Receiver {
  id: string;
  name: string;
}

/** The private inventory panel: what you carry, its text, and who you can hand it to. */
export class InventoryPanel {
  private items: Item[] = [];
  private receivers: Receiver[] = [];

  constructor(private readonly give: (item: string, to: string) => void) {}

  setItems(items: Item[]): void {
    this.items = items;
    this.render();
  }

  /** Called on every state update (~20/s): redraws only on a real change, or a tap would land on a replaced button. */
  setReceivers(receivers: Receiver[]): void {
    const same = receivers.length === this.receivers.length && receivers.every((r, i) => r.id === this.receivers[i].id);
    if (same) return;
    this.receivers = receivers;
    this.render();
  }

  private render(): void {
    // Count on the closed panel: you notice a new item without opening it.
    byId("inventory-title").textContent = this.items.length ? `Inventario (${this.items.length})` : "Inventario";
    byId("inventory").replaceChildren(
      ...(this.items.length ? this.items.map((item) => this.line(item)) : [el("li", "Vacío. Registra los muebles.", "muted")]),
    );
  }

  private line(item: Item): HTMLLIElement {
    const line = el("li", item.nombre);
    if (item.texto) line.append(el("p", item.texto, "muted"));
    if (this.receivers.length === 0) return line;
    // "Dar a" said once: with 4 people around, one long button each filled the whole panel.
    const row = el("div", "Dar a", "give-row");
    for (const { id, name } of this.receivers) {
      const button = el("button", name, "give");
      button.type = "button";
      // Several items repeat the same visible text: say which one to screen readers.
      button.setAttribute("aria-label", `Dar a ${name}: ${item.nombre}`);
      button.addEventListener("click", () => this.give(item.nombre, id));
      row.append(button);
    }
    line.append(row);
    return line;
  }
}
