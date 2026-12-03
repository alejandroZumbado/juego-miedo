import { el } from "../shared/dom.ts";
import type { ZoneView } from "../shared/types.ts";

// Long enough for someone looking at their phone to look up and see which room it was.
const RING_MS = 6000;

/**
 * Servants' bell board: one bell per room. A bell moves when the house scares someone there
 * (message "campana"). Silent on purpose: scare sounds belong to the phones (decided 2026-12-02).
 */
export class BellBoard {
  private readonly bells = new Map<string, { root: HTMLLIElement; plate: HTMLElement }>();

  constructor(private readonly list: HTMLElement, private readonly icon: HTMLTemplateElement) {}

  sync(zones: Record<string, ZoneView>): void {
    for (const [id, zone] of Object.entries(zones)) {
      const bell = this.bells.get(id) ?? this.add(id);
      // Same rule as the floor plan: unseen rooms keep their name secret.
      const name = zone.explored ? zone.name : "???";
      if (bell.plate.textContent === name) continue;
      bell.plate.textContent = name;
      bell.root.classList.toggle("unexplored", !zone.explored);
    }
  }

  ring(zoneId: string): void {
    const root = this.bells.get(zoneId)?.root;
    if (!root) return;
    root.classList.add("ringing");
    setTimeout(() => root.classList.remove("ringing"), RING_MS);
  }

  private add(id: string): { root: HTMLLIElement; plate: HTMLElement } {
    const root = el("li");
    const plate = el("span", "", "plate");
    root.append(this.icon.content.cloneNode(true), plate);
    this.list.append(root);
    const bell = { root, plate };
    this.bells.set(id, bell);
    return bell;
  }
}
