import type { AudioEngine } from "../audio/engine.ts";

const STORAGE_KEY = "juego-miedo:silencio";

/**
 * "Mutear sonido" on the phone: without headphones everyone around hears it (Alejandro
 * 2026-12-13). Sound stays on by default; the choice is remembered on this phone.
 */
export function bindMuteButton(button: HTMLButtonElement, audio: AudioEngine): void {
  const apply = (muted: boolean): void => {
    audio.setMuted(muted);
    // The label says what the tap WILL do, so no aria-pressed (both together read as a contradiction).
    button.textContent = muted ? "Activar sonido" : "Mutear sonido";
    button.classList.toggle("is-muted", muted);
  };
  let muted = localStorage.getItem(STORAGE_KEY) === "si";
  apply(muted);
  // onclick, not addEventListener: joining again rebinds the same button to a new engine, and
  // a leftover listener would toggle twice.
  button.onclick = () => {
    muted = !muted;
    localStorage.setItem(STORAGE_KEY, muted ? "si" : "no");
    apply(muted);
  };
}
