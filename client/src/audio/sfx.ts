import { noiseSource } from "./noise.ts";

/**
 * Synthesized one-shot sounds (no files): decision 2026-12-02 "mixto" = room ambience in code,
 * real recordings only for scares that need realism (see scareSounds.ts). Each function
 * schedules at context time `t` into `out` and cleans up its own nodes when done.
 */
export type Sfx = (ctx: BaseAudioContext, out: AudioNode, t: number, level?: number) => void;

/** Gain with a fast attack and exponential-ish decay. exponentialRamp can't reach 0, hence the floor. */
function envelope(ctx: BaseAudioContext, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = new GainNode(ctx, { gain: 0 });
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

/** Starts a source and stops it after `seconds` (stopped sources are garbage-collected with their chain). */
function play(src: AudioScheduledSourceNode, t: number, seconds: number): void {
  src.start(t);
  src.stop(t + seconds);
}

/** Low body hit: what makes a knock or slam feel heavy. */
function thump(ctx: BaseAudioContext, out: AudioNode, t: number, freq: number, peak: number, decay: number): void {
  const osc = new OscillatorNode(ctx, { type: "sine", frequency: freq });
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.55, t + decay);
  const env = envelope(ctx, t, peak, 0.004, decay);
  osc.connect(env).connect(out);
  play(osc, t, decay + 0.05);
}

/** Short filtered noise burst: the "texture" of wood, steps, impacts. */
function burst(ctx: BaseAudioContext, out: AudioNode, t: number, type: BiquadFilterType, freq: number, peak: number, decay: number): void {
  const src = noiseSource(ctx, "white");
  const filter = new BiquadFilterNode(ctx, { type, frequency: freq, Q: 1 });
  const env = envelope(ctx, t, peak, 0.002, decay);
  src.connect(filter).connect(env).connect(out);
  // Random offset into the buffer: every burst sounds slightly different.
  src.start(t, Math.random() * 3);
  src.stop(t + decay + 0.05);
}

/** Old floorboard / door hinge: a buzzy tone that bends in pitch, through a narrow resonance. */
export const creak: Sfx = (ctx, out, t, level = 1) => {
  const dur = 0.5 + Math.random() * 0.8;
  const base = 60 + Math.random() * 60;
  const osc = new OscillatorNode(ctx, { type: "sawtooth", frequency: base });
  osc.frequency.setValueAtTime(base, t);
  osc.frequency.linearRampToValueAtTime(base * (1.2 + Math.random() * 0.6), t + dur * 0.6);
  osc.frequency.linearRampToValueAtTime(base * 0.9, t + dur);
  const filter = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 700 + Math.random() * 500, Q: 9 });
  const env = new GainNode(ctx, { gain: 0 });
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.35 * level, t + 0.08);
  env.gain.linearRampToValueAtTime(0.2 * level, t + dur * 0.7);
  env.gain.linearRampToValueAtTime(0, t + dur);
  osc.connect(filter).connect(env).connect(out);
  play(osc, t, dur + 0.05);
};

/** Water drop: a quick upward "plip" with a faint repeat (small echo in a stone room). */
export const drip: Sfx = (ctx, out, t, level = 1) => {
  const f = 900 + Math.random() * 700;
  for (const [delay, peak] of [[0, 0.3], [0.09, 0.07]] as const) {
    const osc = new OscillatorNode(ctx, { type: "sine", frequency: f });
    osc.frequency.setValueAtTime(f, t + delay);
    osc.frequency.exponentialRampToValueAtTime(f * 2.2, t + delay + 0.04);
    const env = envelope(ctx, t + delay, peak * level, 0.002, 0.12);
    osc.connect(env).connect(out);
    play(osc, t + delay, 0.2);
  }
};

/** Clock escapement. `high` alternates tick/tock so it doesn't sound like a metronome. */
export function clockTick(ctx: BaseAudioContext, out: AudioNode, t: number, level = 1, high = true): void {
  burst(ctx, out, t, "bandpass", high ? 3200 : 2400, 0.35 * level, 0.03);
  thump(ctx, out, t, high ? 1400 : 1100, 0.05 * level, 0.04);
}

/** Three knocks on a wall, slightly uneven like a hand. */
export const knock: Sfx = (ctx, out, t, level = 1) => {
  [0, 0.28, 0.5].forEach((dt, i) => {
    const at = t + dt + Math.random() * 0.04;
    const peak = (i === 2 ? 1 : 0.8) * level;
    thump(ctx, out, at, 95, 0.9 * peak, 0.18);
    burst(ctx, out, at, "lowpass", 900, 0.5 * peak, 0.08);
  });
};

/** Door slam: big low hit + rattle of the frame. */
export const slam: Sfx = (ctx, out, t, level = 1) => {
  thump(ctx, out, t, 60, 1.2 * level, 0.6);
  burst(ctx, out, t, "lowpass", 600, 1.0 * level, 0.5);
  for (let i = 1; i <= 4; i++) burst(ctx, out, t + 0.05 + i * 0.045, "bandpass", 1800, 0.18 * level / i, 0.04);
};

/** Unintelligible whisper: hiss whose "mouth" (filter) and loudness move in syllables. */
export const whisper: Sfx = (ctx, out, t, level = 1) => {
  const dur = 1.6 + Math.random() * 0.8;
  const src = noiseSource(ctx, "white");
  const filter = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 2500, Q: 4 });
  const env = new GainNode(ctx, { gain: 0 });
  let at = t;
  env.gain.setValueAtTime(0, t);
  while (at < t + dur) {
    const syllable = 0.12 + Math.random() * 0.18;
    filter.frequency.setValueAtTime(1500 + Math.random() * 3000, at);
    env.gain.linearRampToValueAtTime((0.25 + Math.random() * 0.35) * level, at + syllable * 0.3);
    env.gain.linearRampToValueAtTime(0.02 * level, at + syllable);
    at += syllable + Math.random() * 0.08;
  }
  env.gain.linearRampToValueAtTime(0, at + 0.05);
  src.connect(filter).connect(env).connect(out);
  src.start(t, Math.random() * 2);
  src.stop(at + 0.1);
};

/** One footstep on old wood. */
export const step: Sfx = (ctx, out, t, level = 1) => {
  thump(ctx, out, t, 110, 0.5 * level, 0.12);
  burst(ctx, out, t, "lowpass", 500, 0.4 * level, 0.09);
};

/** Electrical "zap" then silence: lights dying. */
export const powerDown: Sfx = (ctx, out, t, level = 1) => {
  const osc = new OscillatorNode(ctx, { type: "sawtooth", frequency: 120 });
  osc.frequency.setValueAtTime(120, t);
  osc.frequency.exponentialRampToValueAtTime(30, t + 0.7);
  const filter = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1200 });
  const env = envelope(ctx, t, 0.35 * level, 0.01, 0.7);
  osc.connect(filter).connect(env).connect(out);
  play(osc, t, 0.8);
  burst(ctx, out, t, "highpass", 4000, 0.3 * level, 0.15);
};
