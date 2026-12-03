import { Client } from "@colyseus/sdk";

const SERVER_PORT = 2567;

/**
 * Colyseus client. Published build: VITE_SERVER_URL (client/.env.production), because
 * the pages (Vercel) and the server (Render) live on different hosts.
 * Local dev: same host that served the page, so a phone that opened
 * http://192.168.x.x:5173 talks to the server on that machine.
 */
export function createGameClient(): Client {
  const publicUrl = import.meta.env.VITE_SERVER_URL;
  if (publicUrl) return new Client(publicUrl);
  const protocol = location.protocol === "https:" ? "https" : "http";
  return new Client(`${protocol}://${location.hostname}:${SERVER_PORT}`);
}

/** Readable message from a join/connection failure (server throws Spanish messages). */
export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string") return err;
  return "No se pudo conectar con el servidor.";
}
