import type { AudioEngine } from "./engine.ts";
import { knock, powerDown, slam, step, whisper, type Sfx } from "./sfx.ts";
import type { ScareEvent, ScareType } from "../shared/types.ts";

// Optional real recordings (CC0) override the synth: drop e.g. public/audio/sustos/portazo.mp3
// and it's used automatically. Missing file = synthesized version (decision 2026-12-02 "mixto").
const FILE_URL = (tipo: ScareType) => `${import.meta.env.BASE_URL}audio/sustos/${tipo}.mp3`;
const SYNTH: Record<ScareType, Sfx> = { golpe: knock, susurro: whisper, portazo: slam, apagon: powerDown, pasos: step };
const ALL: ScareType[] = ["golpe", "susurro", "portazo", "apagon", "pasos"];
// Scares must cut through the room bed.
const SCARE_LEVEL = 1.4;
// "pasos": someone walks past you — this many steps, this far apart, over this distance (m).
const STEPS = 7;
const STEP_GAP = 0.5;
const WALK_DISTANCE = 4;

/** Plays scares at their world point (spatial), from a real recording if there is one. */
export class ScareSounds {
  private readonly files = new Map<ScareType, AudioBuffer | null>();

  constructor(private readonly engine: AudioEngine) {
    for (const tipo of ALL) void this.loadFile(tipo);
  }

  play(event: ScareEvent): void {
    const ctx = this.engine.ctx;
    const t = ctx.currentTime + 0.05;
    // Lights dying is "everywhere": the zap has no direction.
    const out = event.tipo === "apagon" ? this.engine.master : this.engine.panner(event.x, event.z);
    const file = this.files.get(event.tipo);
    if (file) {
      const src = new AudioBufferSourceNode(ctx, { buffer: file });
      src.connect(new GainNode(ctx, { gain: SCARE_LEVEL })).connect(out);
      src.start(t);
    } else if (event.tipo === "pasos" && out instanceof PannerNode) {
      this.walkPast(out, event, t);
    } else {
      SYNTH[event.tipo](ctx, out, t, SCARE_LEVEL);
    }
    if (out instanceof PannerNode) setTimeout(() => out.disconnect(), 10_000);
  }

  /** Steps that move across the room through you: the panner glides while each step fires. */
  private walkPast(panner: PannerNode, event: ScareEvent, t: number): void {
    const angle = Math.random() * Math.PI * 2;
    const dx = Math.cos(angle) * WALK_DISTANCE;
    const dz = Math.sin(angle) * WALK_DISTANCE;
    const end = t + STEPS * STEP_GAP;
    panner.positionX.setValueAtTime(event.x - dx / 2, t);
    panner.positionZ.setValueAtTime(event.z - dz / 2, t);
    panner.positionX.linearRampToValueAtTime(event.x + dx / 2, end);
    panner.positionZ.linearRampToValueAtTime(event.z + dz / 2, end);
    for (let i = 0; i < STEPS; i++) step(this.engine.ctx, panner, t + i * STEP_GAP + Math.random() * 0.05, SCARE_LEVEL);
  }

  private async loadFile(tipo: ScareType): Promise<void> {
    try {
      const res = await fetch(FILE_URL(tipo));
      // Vite's dev server answers missing files with index.html (200): check it's really audio.
      if (!res.ok || !res.headers.get("content-type")?.startsWith("audio/")) {
        this.files.set(tipo, null);
        return;
      }
      this.files.set(tipo, await this.engine.ctx.decodeAudioData(await res.arrayBuffer()));
    } catch (err) {
      // A broken file must not break the game: fall back to the synth and say why.
      console.warn(`Susto "${tipo}": no se pudo usar el archivo, uso sonido sintetizado.`, err);
      this.files.set(tipo, null);
    }
  }
}
