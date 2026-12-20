import { byId, el } from "../shared/dom.ts";

/**
 * Putting a player out, from the list in the TV's lobby. Asks first: that phone can't come back
 * to this room, so a slip of the remote would leave a friend outside.
 */
export class KickDialog {
  onKick: (sessionId: string) => void = () => {};
  private readonly dialog = byId<HTMLDialogElement>("kick");
  private target = "";

  constructor() {
    byId("kick-yes").addEventListener("click", () => this.onKick(this.target));
  }

  /** Small button for one player's line; hidden outside the lobby (tv.css). */
  button(sessionId: string, name: string): HTMLButtonElement {
    const button = el("button", "×", "kick");
    button.type = "button";
    button.setAttribute("aria-label", `Sacar a ${name}`);
    button.addEventListener("click", () => {
      this.target = sessionId;
      byId("kick-title").textContent = `¿Sacar a ${name}?`;
      this.dialog.showModal();
    });
    return button;
  }
}
