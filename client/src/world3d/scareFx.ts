import type { ScareType } from "../shared/types.ts";

// Blackout: lamps and flashlight dead this long (s), then they stutter back.
const BLACKOUT_SECONDS = 2.5;
const RECOVER_SECONDS = 0.8;
// Any other scare: the flashlight stutters briefly (startle cue without hiding the room).
const STUTTER_SECONDS = 0.6;

/**
 * Light multiplier (0..1) for scares, applied to the flashlight and every lamp.
 * Time-based and pure so World3D just asks `level(now)` each frame.
 */
export class ScareFx {
  private kind: "apagon" | "parpadeo" | null = null;
  private startedAt = 0;

  start(tipo: ScareType, now: number): void {
    this.kind = tipo === "apagon" ? "apagon" : "parpadeo";
    this.startedAt = now;
  }

  /** 1 = normal light. */
  level(now: number): number {
    const t = now - this.startedAt;
    if (this.kind === "parpadeo") {
      if (t > STUTTER_SECONDS) return this.finish();
      return stutter(t);
    }
    if (this.kind === "apagon") {
      if (t < BLACKOUT_SECONDS) return 0;
      if (t > BLACKOUT_SECONDS + RECOVER_SECONDS) return this.finish();
      return stutter(t);
    }
    return 1;
  }

  private finish(): number {
    this.kind = null;
    return 1;
  }
}

/** Hard on/off flicker (a dying bulb), not a smooth dim. */
function stutter(t: number): number {
  return Math.sin(t * 47) * Math.sin(t * 13) > 0 ? 1 : 0.1;
}
