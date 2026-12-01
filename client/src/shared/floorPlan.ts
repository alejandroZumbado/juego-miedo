import type { Room } from "@colyseus/sdk";
import type { MapPayload } from "./types.ts";

let current: MapPayload | null = null;

/**
 * Registers the "mapa" handler. Call BEFORE sending "listo", or the plan can arrive
 * with no handler and be dropped. The server re-sends it on every "listo" (reload/reconnect).
 */
export function listenFloorPlan(room: Room, onChange?: (map: MapPayload) => void): void {
  room.onMessage("mapa", (map: MapPayload) => {
    current = map;
    onChange?.(map);
  });
}

/** Latest plan, or null until the first one arrives. */
export function floorPlan(): MapPayload | null {
  return current;
}
