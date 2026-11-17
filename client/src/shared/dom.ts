/**
 * Creates an element with text content. Always textContent (never innerHTML):
 * player names come from other phones and could carry HTML/script.
 */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

/** Looks up a required element; throws so a broken HTML template fails visibly. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Falta el elemento #${id} en el HTML`);
  return node as T;
}
