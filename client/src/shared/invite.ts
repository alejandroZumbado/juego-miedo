import QRCode from "qrcode";
import { el } from "./dom.ts";

/**
 * "Invitar" panel, shared by the TV and the phone (brief _salas_publicas/BRIEF_compartir.md, 2026-12-23):
 * a big QR of the house link, the link itself, "Copiar link" and the system share sheet.
 * Built here in JS so both pages get the very same dialog without duplicating markup.
 */

// Provisional title, same as the manifest; change both when the final name is chosen (docs/NOMBRES.md).
const GAME_NAME = "Juego miedo";
const COPIED_MS = 2500;

/** Link that opens the phone page straight into a house; without a code, the game's front door. */
export function inviteLink(base: string, code?: string): string {
  return code ? `${base}/?sala=${code}` : `${base}/`;
}

/** Where phones go. Published: VITE_PHONE_URL (itch.io TV) or this same site. Local dev passes the LAN address. */
export function phoneBase(devBase?: string): string {
  const phoneUrl = import.meta.env.VITE_PHONE_URL;
  if (phoneUrl) return phoneUrl;
  return import.meta.env.DEV && devBase ? devBase : location.origin;
}

export class InviteDialog {
  private readonly dialog = el("dialog", "", "invite-dialog") as HTMLDialogElement;
  private readonly title = el("h2", "");
  private readonly qr = document.createElement("canvas");
  private readonly link = el("output", "", "invite-link");
  private readonly feedback = el("p", "", "invite-feedback");
  private readonly shareButton = el("button", "Compartir") as HTMLButtonElement;
  private url = "";
  private shareText = "";
  private timer = 0;

  constructor() {
    this.title.id = "invite-title";
    this.dialog.setAttribute("aria-labelledby", this.title.id);
    // Tap outside / back gesture / Esc closes it: it's only information, nothing is lost.
    this.dialog.setAttribute("closedby", "any");
    this.qr.setAttribute("role", "img");
    this.qr.className = "invite-qr";
    this.feedback.setAttribute("role", "status");
    const copyButton = el("button", "Copiar link") as HTMLButtonElement;
    copyButton.type = "button";
    copyButton.addEventListener("click", () => void this.copy());
    this.shareButton.type = "button";
    this.shareButton.addEventListener("click", () => void this.share());
    // Not every browser has the share sheet (desktop Firefox, some smart TVs): there, copying is the way.
    this.shareButton.hidden = typeof navigator.share !== "function";
    // "small" styles it on the TV, "quiet" on the phone (each page defines one of them).
    const close = el("button", "Cerrar", "small quiet") as HTMLButtonElement;
    close.type = "button";
    close.addEventListener("click", () => this.dialog.close());
    const actions = el("div", "", "invite-actions");
    actions.append(this.shareButton, copyButton, close);
    this.dialog.append(this.title, this.qr, this.link, actions, this.feedback);
    document.body.append(this.dialog);
    this.lightDismissFallback();
  }

  /**
   * Opens the panel for one house (code) or for the game itself (no code: "Compartir juego").
   * @param base phone site address, see phoneBase().
   */
  async open(base: string, code?: string): Promise<void> {
    this.url = inviteLink(base, code);
    this.title.textContent = code ? `Invitar a la casa ${code}` : `Compartir ${GAME_NAME}`;
    this.shareText = code ? `¡Juega conmigo a ${GAME_NAME}! Sala ${code}:` : `¡Juega conmigo a ${GAME_NAME}! Terror en grupo: la TV y tu celular.`;
    this.link.textContent = this.url;
    this.qr.setAttribute("aria-label", `Código QR de ${this.url}`);
    this.feedback.textContent = "";
    await QRCode.toCanvas(this.qr, this.url, { width: 360, margin: 2, color: { dark: "#1f1a16", light: "#efe6d0" } });
    this.dialog.showModal();
  }

  private async share(): Promise<void> {
    try {
      await navigator.share({ title: GAME_NAME, text: this.shareText, url: this.url });
    } catch (err) {
      // Closing the share sheet is a choice, not a failure; anything else falls back to copying.
      if ((err as Error).name !== "AbortError") await this.copy();
    }
  }

  private async copy(): Promise<void> {
    const text = `${this.shareText} ${this.url}`;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // Local tests open the phone page over plain http on the LAN, where navigator.clipboard doesn't exist.
      ok = legacyCopy(text);
    }
    this.say(ok ? "Link copiado. Pégalo en un mensaje." : "No se pudo copiar. Mantén el dedo sobre el link para copiarlo.");
  }

  private say(message: string): void {
    clearTimeout(this.timer);
    this.feedback.textContent = message;
    this.timer = window.setTimeout(() => (this.feedback.textContent = ""), COPIED_MS);
  }

  /** closedby="any" is missing in Safari: close on a tap on the backdrop by hand. */
  private lightDismissFallback(): void {
    if ("closedBy" in HTMLDialogElement.prototype) return;
    this.dialog.addEventListener("click", (event) => {
      if (event.target !== this.dialog) return;
      const r = this.dialog.getBoundingClientRect();
      const inside = r.top <= event.clientY && event.clientY <= r.bottom && r.left <= event.clientX && event.clientX <= r.right;
      if (!inside) this.dialog.close();
    });
  }
}

/** Deprecated copy path, only when the async clipboard is missing (non-secure page) or refused. */
function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  // Inside the dialog: a modal makes the rest of the page inert, so a field outside can't be selected.
  (document.querySelector("dialog[open]") ?? document.body).append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}
