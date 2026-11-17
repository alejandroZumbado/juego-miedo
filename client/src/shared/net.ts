import { Client } from "@colyseus/sdk";

const SERVER_PORT = 2567;

/**
 * Colyseus client pointed at the same host that served the page, so a phone
 * that opened http://192.168.x.x:5173 talks to the server on that machine.
 * (Remote play later = deploy server and point this at its public URL.)
 */
export function createGameClient(): Client {
  const protocol = location.protocol === "https:" ? "https" : "http";
  return new Client(`${protocol}://${location.hostname}:${SERVER_PORT}`);
}

/** Readable message from a join/connection failure (server throws Spanish messages). */
export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string") return err;
  return "No se pudo conectar con el servidor.";
}
