import type * as THREE from "three";

/** On-screen perf readout (phone with ?stats): to measure low-end phones during playtests. */
export class Stats {
  private frames = 0;
  private elapsed = 0;
  private worstMs = 0;

  constructor(private readonly el: HTMLElement, private readonly quality: string) {}

  /** Call once per frame; refreshes the text twice per second (DOM writes every frame cost too). */
  tick(dt: number, renderer: THREE.WebGLRenderer): void {
    this.frames++;
    this.elapsed += dt;
    this.worstMs = Math.max(this.worstMs, dt * 1000);
    if (this.elapsed < 0.5) return;
    const fps = this.frames / this.elapsed;
    const { calls, triangles } = renderer.info.render;
    this.el.textContent =
      `calidad ${this.quality}  ${fps.toFixed(0)} fps  peor ${this.worstMs.toFixed(0)} ms\n` +
      `draw calls ${calls}  tris ${(triangles / 1000).toFixed(1)}k  px ${renderer.getPixelRatio()}`;
    this.frames = 0;
    this.elapsed = 0;
    this.worstMs = 0;
  }
}
