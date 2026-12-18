// Sound sits about ear height above the floor; panners and listener share it so only X/Z matter.
const EAR_HEIGHT = 1.2;
// Distance (m) at which a spatial sound plays at full volume; beyond it, it fades (inverse model).
const PANNER_REF_DISTANCE = 1.5;

/** Safari 16.4+: lets Web Audio play with the iPhone's silent switch on. Not in TS's DOM types yet. */
interface AudioSessionNavigator {
  audioSession?: { type: string };
}

/**
 * Owns the single AudioContext of the page + master volume + the listener.
 * Browsers start audio "suspended" until a user gesture, so this resumes it on the first
 * tap/click/key and keeps listening until it's actually running (iOS sometimes needs two).
 */
export class AudioEngine {
  readonly ctx = new AudioContext();
  readonly master: GainNode;
  private readonly unlockEvents = ["pointerdown", "touchend", "keydown"] as const;

  constructor(private readonly volume: number) {
    const nav = navigator as Navigator & AudioSessionNavigator;
    if (nav.audioSession) nav.audioSession.type = "playback";
    this.master = new GainNode(this.ctx, { gain: volume });
    this.master.connect(this.ctx.destination);
    // Fixed top-down camera with north up: ears face "screen up" (-Z), so a sound to the right
    // of you ON SCREEN comes from your right. Turning the flashlight does NOT turn the ears:
    // with a camera that never rotates, rotating ears would flip left/right and confuse.
    const l = this.ctx.listener;
    if (l.forwardX) {
      l.forwardX.value = 0;
      l.forwardY.value = 0;
      l.forwardZ.value = -1;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setOrientation(0, 0, -1, 0, 1, 0); // Firefox: no AudioParam orientation.
    }
    for (const type of this.unlockEvents) document.addEventListener(type, this.unlock, { capture: true });
    // Screen locked / tab hidden: stop the sound (and its timers' pile-up) until we're back.
    document.addEventListener("visibilitychange", this.onVisibility);
    this.unlock();
  }

  get running(): boolean {
    return this.ctx.state === "running";
  }

  /** Silences everything but keeps it running, so turning it back on is instant and in sync. */
  setMuted(muted: boolean): void {
    // Short fade (not .value): cutting a wave mid-cycle clicks.
    this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
  }

  /** Moves your ears to the player's rendered position. Call every frame. */
  setListener(x: number, z: number): void {
    const l = this.ctx.listener;
    if (l.positionX) {
      const t = this.ctx.currentTime;
      // setTargetAtTime (not .value): avoids zipper clicks on moving spatial sounds.
      l.positionX.setTargetAtTime(x, t, 0.02);
      l.positionY.setTargetAtTime(EAR_HEIGHT, t, 0.02);
      l.positionZ.setTargetAtTime(z, t, 0.02);
    } else {
      l.setPosition(x, EAR_HEIGHT, z);
    }
  }

  /** Spatial output at a world point (HRTF: sounds "around" you on headphones, panned on speakers). */
  panner(x: number, z: number): PannerNode {
    const panner = new PannerNode(this.ctx, {
      panningModel: "HRTF",
      distanceModel: "inverse",
      refDistance: PANNER_REF_DISTANCE,
      rolloffFactor: 1,
      positionX: x,
      positionY: EAR_HEIGHT,
      positionZ: z,
    });
    panner.connect(this.master);
    return panner;
  }

  /** Frees the audio hardware (leaving a game: rejoining builds a new engine). */
  dispose(): void {
    for (const type of this.unlockEvents) document.removeEventListener(type, this.unlock, { capture: true });
    document.removeEventListener("visibilitychange", this.onVisibility);
    void this.ctx.close();
  }

  private readonly unlock = (): void => {
    if (this.ctx.state === "closed" || document.hidden) return;
    this.ctx.resume().catch((err: unknown) => {
      // Expected before the first gesture; the next tap retries.
      console.debug("Audio aún bloqueado por el navegador:", err);
    });
  };

  private readonly onVisibility = (): void => {
    if (this.ctx.state === "closed") return;
    if (document.hidden) void this.ctx.suspend();
    else this.unlock();
  };
}
