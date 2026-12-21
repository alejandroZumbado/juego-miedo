import { Client } from "@colyseus/sdk";

const SERVER_PORT = 2567;

/**
 * Colyseus client. Published build: VITE_SERVER_URL (client/.env.production), because
 * the pages (Vercel) and the server (Render) live on different hosts.
 * Local dev: same host that served the page, so a phone that opened
 * http://192.168.x.x:5173 talks to the server on that machine.
 */
export function createGameClient(): Client {
  return new Client(serverUrl());
}

function serverUrl(): string {
  const publicUrl = import.meta.env.VITE_SERVER_URL;
  if (publicUrl) return publicUrl;
  const protocol = location.protocol === "https:" ? "https" : "http";
  return `${protocol}://${location.hostname}:${SERVER_PORT}`;
}

/** The TV put this phone out of the room, now or before. Keep equal to KICKED_CODE in server/src/game/doorkeeper.ts. */
export const KICKED = 4100;
export const KICKED_MESSAGE = "Te sacaron de esta casa. Puedes entrar en otra.";

export function wasKicked(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === KICKED;
}

/** Colyseus' answer to a reconnection when the seat is no longer kept (MATCHMAKE_EXPIRED). */
export const SEAT_EXPIRED = 524;

// Colyseus' "that room doesn't exist or is full" (MATCHMAKE_INVALID_ROOM_ID).
const NO_SUCH_ROOM = 522;

/**
 * Why a phone couldn't enter. A wrong code needs its own path: Colyseus answers it with HTTP 522,
 * and Render's proxy swaps that for its own page without CORS, so the browser only reports a
 * generic network error. If the server does answer something else, the code was the problem.
 */
export async function joinErrorMessage(err: unknown): Promise<string> {
  const code = (err as { code?: unknown } | null)?.code;
  // Anything the server itself refused carries a number; the SDK wraps fetch failures without one.
  const networkError = typeof code !== "number";
  if (code === NO_SUCH_ROOM || (networkError && (await serverAnswers()))) return "No hay una sala con ese código, o ya está llena.";
  return networkError ? "No hay conexión con el servidor. Revisa tu internet e intenta otra vez." : errorMessage(err);
}

async function serverAnswers(): Promise<boolean> {
  try {
    // no-cors: only whether it answers matters, not what.
    await fetch(serverUrl(), { mode: "no-cors", cache: "no-store" });
    return true;
  } catch {
    return false;
  }
}

/** Readable message from a join/connection failure (server throws Spanish messages). */
export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string") return err;
  return "No se pudo conectar con el servidor.";
}
