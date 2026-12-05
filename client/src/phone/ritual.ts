import { byId, el } from "../shared/dom.ts";
import type { MansionView } from "../shared/types.ts";

/** This phone's secret symbols during the ritual. The order to touch them in is only on the TV. */
export class RitualPanel {
  private symbols: string[] = [];
  private touched: string[] = [];

  constructor(private readonly touch: (symbol: string) => void) {}

  setSymbols(symbols: string[]): void {
    this.symbols = symbols;
    this.render();
  }

  /** Called on every state update (~20/s): redraws only when a symbol was really touched. */
  setView({ ritual }: MansionView): void {
    const touched = ritual.order.slice(0, ritual.done);
    if (touched.join() === this.touched.join()) return;
    this.touched = touched;
    this.render();
  }

  private render(): void {
    byId("ritual").hidden = this.symbols.length === 0;
    byId("symbols").replaceChildren(
      ...this.symbols.map((symbol) => {
        const button = el("button", symbol);
        button.type = "button";
        button.disabled = this.touched.includes(symbol);
        button.addEventListener("click", () => this.touch(symbol));
        return button;
      }),
    );
  }
}
