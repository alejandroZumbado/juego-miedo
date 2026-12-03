// Below this the bar turns red: the player should worry.
const LOW_SANITY = 30;

/** Paints a 0–100 sanity value on a `.sanity` bar and exposes it to screen readers. */
export function setSanity(bar: HTMLElement, value: number): void {
  const text = String(value);
  // State arrives ~20×/s: skip the DOM when nothing changed.
  if (bar.getAttribute("aria-valuenow") === text) return;
  bar.setAttribute("role", "meter");
  bar.setAttribute("aria-label", "Cordura");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  bar.setAttribute("aria-valuenow", text);
  bar.style.setProperty("--level", String(value / 100));
  bar.classList.toggle("low", value < LOW_SANITY);
}
