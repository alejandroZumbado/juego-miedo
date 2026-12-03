import type { ZoneDef } from "./scenario.ts";

/** Random scares the house can play. The client knows how each one sounds/looks. */
export const SCARE_TYPES = ["golpe", "susurro", "portazo", "apagon", "pasos"] as const;
export type ScareType = (typeof SCARE_TYPES)[number];

/** Looping room sound beds. Picked per room in the scenario JSON (`ambiente`). */
export const AMBIENCE_TYPES = ["casa", "viento", "goteo", "reloj", "cripta"] as const;
export type AmbienceType = (typeof AMBIENCE_TYPES)[number];

/** Message "susto", sent only to the phones in that room. (x, z) = world point the sound comes from. */
export interface ScareEvent {
  tipo: ScareType;
  x: number;
  z: number;
}

// Let players learn the controls before the house starts reacting.
const FIRST_SCARE_DELAY_S = 45;
// Same room can't scare twice in a row too fast: repeated scares stop being scary.
const ROOM_COOLDOWN_S = 60;
// Whole house: avoids two rooms firing back to back (TV narration would read as spam).
const GLOBAL_COOLDOWN_S = 20;
// Chance per second for a ready, occupied room: mean wait ~40 s once cooldowns pass.
const RATE_PER_SECOND = 1 / 40;
// Scare point stays this far from the walls so the sound doesn't come from "inside" them.
const WALL_MARGIN = 0.5;

/** Narrator line per scare. Public on purpose: everyone sees on the TV who is in which room anyway. */
const NARRATION: Record<ScareType, (room: string) => string> = {
  golpe: (room) => `Algo golpea las paredes de ${room}.`,
  susurro: (room) => `Un susurro recorre ${room}.`,
  portazo: (room) => `Una puerta se cierra de golpe cerca de ${room}.`,
  apagon: (room) => `Las luces de ${room} se apagan un instante.`,
  pasos: (room) => `Se oyen pasos en ${room}… y no son de nadie.`,
};

export function narrationFor(event: ScareEvent, roomName: string): string {
  return NARRATION[event.tipo](roomName);
}

/**
 * Decides WHEN and WHERE the house scares, server-side (decided 2026-12-02): every phone in
 * the room gets the same scare at the same point, and sanity can hook in here later.
 * Pure logic, no network: the room asks every tick and sends what this returns.
 */
export class ScareDirector {
  private elapsed = 0;
  private lastGlobal = -Infinity;
  private readonly lastByRoom = new Map<string, number>();
  private readonly lastTypeByRoom = new Map<string, ScareType>();

  /** @param rng injectable for tests; returns [0, 1). */
  constructor(private readonly zones: readonly ZoneDef[], private readonly rng: () => number = Math.random) {}

  /**
   * Advances time; returns at most one scare per tick (never two rooms at once).
   * @param occupied ids of rooms with at least one connected player.
   */
  tick(dt: number, occupied: ReadonlySet<string>): { zone: ZoneDef; event: ScareEvent } | null {
    this.elapsed += dt;
    if (this.elapsed < FIRST_SCARE_DELAY_S) return null;
    if (this.elapsed - this.lastGlobal < GLOBAL_COOLDOWN_S) return null;
    for (const zone of this.zones) {
      if (!occupied.has(zone.id)) continue;
      if (this.elapsed - (this.lastByRoom.get(zone.id) ?? -Infinity) < ROOM_COOLDOWN_S) continue;
      if (this.rng() >= RATE_PER_SECOND * dt) continue;
      return { zone, event: this.fire(zone) };
    }
    return null;
  }

  private fire(zone: ZoneDef): ScareEvent {
    this.lastGlobal = this.elapsed;
    this.lastByRoom.set(zone.id, this.elapsed);
    const tipo = this.pickType(zone);
    this.lastTypeByRoom.set(zone.id, tipo);
    const r = zone.rect;
    return {
      tipo,
      x: r.x + WALL_MARGIN + this.rng() * Math.max(0, r.ancho - 2 * WALL_MARGIN),
      z: r.z + WALL_MARGIN + this.rng() * Math.max(0, r.fondo - 2 * WALL_MARGIN),
    };
  }

  /** Room's own list (scenario `sustos`) or all; never the same one twice in a row if there's a choice. */
  private pickType(zone: ZoneDef): ScareType {
    const allowed = zone.sustos && zone.sustos.length > 0 ? zone.sustos : SCARE_TYPES;
    const last = this.lastTypeByRoom.get(zone.id);
    const options = allowed.length > 1 ? allowed.filter((t) => t !== last) : allowed;
    return options[Math.floor(this.rng() * options.length)];
  }
}
