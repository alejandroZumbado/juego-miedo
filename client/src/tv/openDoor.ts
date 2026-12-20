import { byId } from "../shared/dom.ts";

const STORAGE_KEY = "juego-miedo:casa-abierta";
const HELP = {
  open: "Sale en la lista: puede entrar gente que no conoces.",
  closed: "Solo entra quien tenga el código o el QR.",
};

/**
 * Lobby switch on the TV: open = anyone finds the room in the list; closed = code and QR only.
 * Open by default (Alejandro, 2026-12-19); this screen remembers the last choice.
 */
export class OpenDoor {
  onToggle: (open: boolean) => void = () => {};
  private readonly box = byId<HTMLInputElement>("open-door");

  constructor() {
    this.sync(OpenDoor.remembered());
    this.box.addEventListener("change", () => {
      const open = this.box.checked;
      try {
        localStorage.setItem(STORAGE_KEY, open ? "si" : "no");
      } catch {
        console.warn("No se pudo recordar si la casa queda abierta.");
      }
      // The help text waits for the server (sync): it must never say "closed" while it isn't.
      this.onToggle(open);
    });
  }

  static remembered(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) !== "no";
    } catch {
      return true;
    }
  }

  sync(open: boolean): void {
    this.box.checked = open;
    const help = open ? HELP.open : HELP.closed;
    if (byId("open-help").textContent !== help) byId("open-help").textContent = help;
  }
}
