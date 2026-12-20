const STORAGE_KEY = "juego-miedo:celular";

/**
 * Random id of this phone, so a room can keep out someone its TV removed. Says nothing about the
 * person, only goes to the room server, and is forgotten there when the room closes.
 */
export function deviceId(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return saved;
    localStorage.setItem(STORAGE_KEY, forThisPage);
  } catch {
    console.warn("No se pudo guardar el id del celular; vale hasta cerrar la página.");
  }
  return forThisPage;
}

// Not crypto.randomUUID: it doesn't exist on http pages (local games over Wi-Fi).
const forThisPage = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
