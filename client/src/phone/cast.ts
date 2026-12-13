import { byId } from "../shared/dom.ts";
import { characterOf } from "../shared/characters.ts";
import type { CharacterInfo, MansionView } from "../shared/types.ts";

/**
 * Lobby picker "Elige quién eres" plus the "who am I" line in the HUD.
 * Sends only the wish ("personaje"); the server decides (first tap wins a contested card),
 * and the radios always mirror the public state, never the local click.
 */
export class CastPanel {
  private readonly panel = byId<HTMLFieldSetElement>("cast");
  private readonly options = byId("cast-options");
  private readonly line = byId("cast-line");
  private readonly who = byId("who");
  private readonly inputs = new Map<string, HTMLInputElement>();
  private readonly takenNote = new Map<string, HTMLElement>();
  private renderedKey = "";

  constructor(private readonly onPick: (id: string) => void) {}

  /** Builds the cards once, from the plan's catalog. */
  setCatalog(list: readonly CharacterInfo[]): void {
    if (this.inputs.size > 0) return; // Reconnects re-send the same plan.
    // A new seat builds a new panel: drop the cards a previous one left in the page.
    this.options.replaceChildren();
    for (const c of list) {
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "personaje";
      input.value = c.id;
      input.addEventListener("change", () => input.checked && this.onPick(c.id));
      const text = document.createElement("span");
      const note = document.createElement("small");
      text.append(c.oficio, " ", note);
      const label = document.createElement("label");
      label.style.setProperty("--character", c.color);
      label.append(input, text);
      this.options.append(label);
      this.inputs.set(c.id, input);
      this.takenNote.set(c.id, note);
    }
  }

  setView(view: MansionView, mySessionId: string): void {
    const me = view.players[mySessionId];
    const mine = characterOf(me);
    this.who.textContent = mine ? `Eres ${mine.oficio}` : "";
    if (mine) this.who.style.setProperty("--character", mine.color);

    this.panel.hidden = view.phase !== "espera" || this.inputs.size === 0;
    if (this.panel.hidden || !me) return;
    // State arrives many times per second: only touch the DOM when the cast changed.
    const takenBy = new Map(Object.entries(view.players).map(([id, p]) => [p.character, id] as const));
    const key = [...takenBy].join("|");
    if (key === this.renderedKey) return;
    this.renderedKey = key;
    for (const [id, input] of this.inputs) {
      const owner = takenBy.get(id);
      input.checked = id === me.character;
      input.disabled = owner !== undefined && owner !== mySessionId;
      this.takenNote.get(id)!.textContent = input.disabled ? `(${view.players[owner!].name})` : "";
    }
    this.line.textContent = mine?.frase ?? "";
  }
}
