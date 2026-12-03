export type NoiseColor = "white" | "brown";

// Long enough that the loop point isn't heard as a rhythm.
const NOISE_SECONDS = 4;
const cache = new WeakMap<BaseAudioContext, Map<NoiseColor, AudioBuffer>>();

/**
 * Shared noise buffer per context: every wind bed, whisper and thump is filtered noise,
 * so generating it once saves CPU and memory on phones.
 * White = hiss (wind, whispers); brown = deep rumble (room tone, basement).
 */
export function noiseBuffer(ctx: BaseAudioContext, color: NoiseColor): AudioBuffer {
  let byColor = cache.get(ctx);
  if (!byColor) cache.set(ctx, (byColor = new Map()));
  const existing = byColor.get(color);
  if (existing) return existing;

  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * NOISE_SECONDS), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    if (color === "white") {
      data[i] = white;
    } else {
      // Leaky integrator of white noise; ×3.5 brings it back to roughly white's loudness.
      brown = (brown + 0.02 * white) / 1.02;
      data[i] = brown * 3.5;
    }
  }
  byColor.set(color, buffer);
  return buffer;
}

/** One-shot or looping noise source (caller starts it). */
export function noiseSource(ctx: BaseAudioContext, color: NoiseColor, loop = false): AudioBufferSourceNode {
  return new AudioBufferSourceNode(ctx, { buffer: noiseBuffer(ctx, color), loop, loopStart: 0 });
}
