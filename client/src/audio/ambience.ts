import type { AudioEngine } from "./engine.ts";
import { noiseSource, type NoiseColor } from "./noise.ts";
import { clockTick, creak, drip, type Sfx } from "./sfx.ts";
import type { AmbienceType } from "../shared/types.ts";

/** Continuous filtered-noise bed (room tone, wind, rumble). `wobble` = slow movement like gusts. */
interface Bed {
  noise: NoiseColor;
  filter: BiquadFilterType;
  freq: number;
  q: number;
  gain: number;
  wobble?: { rate: number; freqDepth: number; gainDepth: number };
}

/** Random one-shot sprinkled over the bed. `every` = [min, max] seconds between plays. */
interface Spot {
  sound: Sfx;
  every: [number, number];
  level: number;
}

interface Preset {
  bed: Bed;
  spots: Spot[];
  /** Clock ticking: alternating tick/tock at this period (s). */
  clock?: number;
}

/** TV-only bed: the whole house heard from afar (not a room the server knows). */
export type AmbiencePreset = AmbienceType | "mansion";

// Levels are estimates, never checked by ear: adjust after listening on real phones.
const PRESETS: Record<AmbiencePreset, Preset> = {
  casa: {
    bed: { noise: "brown", filter: "lowpass", freq: 220, q: 0.7, gain: 0.12 },
    spots: [{ sound: creak, every: [6, 14], level: 0.6 }],
  },
  viento: {
    bed: { noise: "white", filter: "bandpass", freq: 450, q: 0.9, gain: 0.16, wobble: { rate: 0.13, freqDepth: 250, gainDepth: 0.08 } },
    spots: [{ sound: creak, every: [5, 11], level: 0.8 }],
  },
  goteo: {
    bed: { noise: "brown", filter: "lowpass", freq: 160, q: 0.7, gain: 0.08 },
    spots: [{ sound: drip, every: [1.2, 4], level: 0.8 }],
  },
  reloj: {
    bed: { noise: "brown", filter: "lowpass", freq: 200, q: 0.7, gain: 0.08 },
    spots: [{ sound: creak, every: [10, 20], level: 0.5 }],
    clock: 1,
  },
  cripta: {
    bed: { noise: "brown", filter: "lowpass", freq: 90, q: 1.2, gain: 0.3, wobble: { rate: 0.07, freqDepth: 30, gainDepth: 0.1 } },
    spots: [{ sound: drip, every: [3, 7], level: 0.6 }],
  },
  mansion: {
    bed: { noise: "white", filter: "bandpass", freq: 380, q: 0.8, gain: 0.1, wobble: { rate: 0.09, freqDepth: 200, gainDepth: 0.05 } },
    spots: [{ sound: creak, every: [12, 25], level: 0.4 }],
    clock: 1.5,
  },
};

// Crossfade between rooms (s): long enough to feel like walking through a doorway.
const FADE_SECONDS = 1.5;
// Scheduling slightly ahead of "now" so the first sample isn't cut.
const LEAD = 0.05;

/** One preset playing: its bed, LFO and the timers of its spot sounds. */
class Layer {
  readonly out: GainNode;
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private stopped = false;

  constructor(private readonly engine: AudioEngine, private readonly preset: Preset, dest: AudioNode) {
    const ctx = engine.ctx;
    this.out = new GainNode(ctx, { gain: 0 });
    this.out.connect(dest);
    this.out.gain.setTargetAtTime(1, ctx.currentTime, FADE_SECONDS / 3);
    this.startBed(preset.bed);
    for (const spot of preset.spots) this.scheduleSpot(spot);
    if (preset.clock) this.scheduleClock(preset.clock, true);
  }

  /** Fades out, then frees every node and timer. */
  stop(): void {
    this.stopped = true;
    const t = this.engine.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, FADE_SECONDS / 3);
    for (const timer of this.timers) clearTimeout(timer);
    for (const src of this.sources) src.stop(t + FADE_SECONDS * 2);
    setTimeout(() => this.out.disconnect(), FADE_SECONDS * 2000 + 100);
  }

  private startBed(bed: Bed): void {
    const ctx = this.engine.ctx;
    const src = noiseSource(ctx, bed.noise, true);
    const filter = new BiquadFilterNode(ctx, { type: bed.filter, frequency: bed.freq, Q: bed.q });
    const gain = new GainNode(ctx, { gain: bed.gain });
    src.connect(filter).connect(gain).connect(this.out);
    src.start(ctx.currentTime + LEAD, Math.random() * 3);
    this.sources.push(src);
    if (!bed.wobble) return;
    // One slow LFO moves both the filter (pitch of the wind) and the volume (gusts).
    const lfo = new OscillatorNode(ctx, { type: "sine", frequency: bed.wobble.rate });
    lfo.connect(new GainNode(ctx, { gain: bed.wobble.freqDepth })).connect(filter.frequency);
    lfo.connect(new GainNode(ctx, { gain: bed.wobble.gainDepth })).connect(gain.gain);
    lfo.start();
    this.sources.push(lfo);
  }

  private scheduleSpot(spot: Spot): void {
    const [min, max] = spot.every;
    this.later(min + Math.random() * (max - min), () => {
      // Random stereo position so repeats don't all come from the same place.
      const pan = new StereoPannerNode(this.engine.ctx, { pan: Math.random() * 1.6 - 0.8 });
      pan.connect(this.out);
      spot.sound(this.engine.ctx, pan, this.engine.ctx.currentTime + LEAD, spot.level);
      this.scheduleSpot(spot);
    });
  }

  private scheduleClock(period: number, high: boolean): void {
    this.later(period, () => {
      clockTick(this.engine.ctx, this.out, this.engine.ctx.currentTime + LEAD, 0.5, high);
      this.scheduleClock(period, !high);
    });
  }

  /**
   * setTimeout keeps firing while the context is suspended (hidden tab, locked phone);
   * playing then would stack every missed sound into one burst on resume, so skip those.
   */
  private later(seconds: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (this.stopped) return;
      if (this.engine.running) run();
      else this.later(seconds, run);
    }, seconds * 1000);
    this.timers.add(timer);
  }
}

/** The ambience of the room you're in: crossfades when you walk into a room with another preset. */
export class Ambience {
  private readonly bus: GainNode;
  private current: { preset: AmbiencePreset; layer: Layer } | null = null;

  constructor(private readonly engine: AudioEngine, private readonly volume = 1) {
    this.bus = new GainNode(engine.ctx, { gain: volume });
    this.bus.connect(engine.master);
  }

  /** Same preset as now = no-op, so it's safe to call every frame. */
  set(preset: AmbiencePreset): void {
    if (this.current?.preset === preset) return;
    this.current?.layer.stop();
    this.current = { preset, layer: new Layer(this.engine, PRESETS[preset], this.bus) };
  }

  /** Quick dip (lights dying / big scare): silence sells the moment more than more noise. */
  duck(seconds: number): void {
    const t = this.engine.ctx.currentTime;
    const g = this.bus.gain;
    // Base volume, not g.value: a duck during another duck would otherwise "restore" to the dip.
    const normal = this.volume;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(normal * 0.1, t + 0.15);
    g.setValueAtTime(normal * 0.1, t + seconds);
    g.linearRampToValueAtTime(normal, t + seconds + 1);
  }
}
