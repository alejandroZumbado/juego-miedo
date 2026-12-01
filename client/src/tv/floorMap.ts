import type { MansionView, MapPayload, PlayerView, RectView } from "../shared/types.ts";

// Same smoothing as the phone avatars (world3d/avatars.ts): hides the server's 20 Hz steps.
const FOLLOW_RATE = 15;
const SNAP_DISTANCE = 3;
const PADDING_PX = 24;
// Dots must stay visible from the sofa even if the real 0.3 m radius maps to a few pixels.
const MIN_DOT_PX = 8;
// Distinct, dark-background-friendly hues; picked by sessionId so a player keeps their color.
const PALETTE = ["#e07a5f", "#81b29a", "#f2cc8f", "#6d9dc5", "#c77dff", "#ff8fab", "#90be6d", "#f9844a", "#4cc9f0", "#e9c46a"];
const COLORS = {
  background: "#0d0b10",
  explored: "#2a2430",
  unexplored: "#141117",
  furniture: "#4a404f",
  wall: "#8a8292",
  label: "#e8e2d6",
  unexploredLabel: "#5e5666",
  offline: "#5e5666",
};

interface Dot {
  x: number;
  z: number;
  facing: number;
  target: PlayerView;
}

/**
 * The TV's public floor plan: every room, wall and player dot. Draws only PUBLIC data
 * (map + public state); unexplored rooms stay "???" so the TV doesn't spoil the house.
 */
export class FloorMap {
  private readonly ctx: CanvasRenderingContext2D;
  private map: MapPayload | null = null;
  private view: MansionView | null = null;
  private readonly dots = new Map<string, Dot>();
  private lastTime = performance.now();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Este navegador no puede dibujar el mapa (sin canvas 2D).");
    this.ctx = ctx;
    new ResizeObserver(() => this.resize()).observe(canvas);
    requestAnimationFrame((t) => this.frame(t));
  }

  setMap(map: MapPayload): void {
    this.map = map;
    const b = bounds(map);
    // Canvas keeps the house's proportions; CSS caps its height.
    this.canvas.style.aspectRatio = `${b.ancho} / ${b.fondo}`;
  }

  setView(view: MansionView): void {
    this.view = view;
    for (const [id, p] of Object.entries(view.players)) {
      const dot = this.dots.get(id);
      if (!dot || Math.hypot(dot.x - p.x, dot.z - p.z) > SNAP_DISTANCE) {
        this.dots.set(id, { x: p.x, z: p.z, facing: p.facing, target: p });
      } else dot.target = p;
    }
    for (const id of this.dots.keys()) if (!view.players[id]) this.dots.delete(id);
  }

  private resize(): void {
    const dpr = devicePixelRatio || 1;
    this.canvas.width = Math.round(this.canvas.clientWidth * dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * dpr);
  }

  private frame(time: number): void {
    // Clamp dt: a backgrounded tab returns with a huge delta.
    const dt = Math.min((time - this.lastTime) / 1000, 0.1);
    this.lastTime = time;
    const blend = 1 - Math.exp(-FOLLOW_RATE * dt);
    for (const dot of this.dots.values()) {
      dot.x += (dot.target.x - dot.x) * blend;
      dot.z += (dot.target.z - dot.z) * blend;
      dot.facing += Math.atan2(Math.sin(dot.target.facing - dot.facing), Math.cos(dot.target.facing - dot.facing)) * blend;
    }
    this.draw();
    requestAnimationFrame((t) => this.frame(t));
  }

  private draw(): void {
    const { ctx, canvas, map } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!map || canvas.width === 0) return;

    // World meters → canvas pixels, fitted with padding and centered.
    const b = bounds(map);
    const pad = PADDING_PX * (devicePixelRatio || 1);
    const scale = Math.min((canvas.width - 2 * pad) / b.ancho, (canvas.height - 2 * pad) / b.fondo);
    const offsetX = (canvas.width - b.ancho * scale) / 2 - b.x * scale;
    const offsetY = (canvas.height - b.fondo * scale) / 2 - b.z * scale;
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);

    this.drawRooms(map);
    ctx.fillStyle = COLORS.wall;
    for (const w of map.paredes) ctx.fillRect(w.x, w.z, w.ancho, w.fondo);
    this.drawPlayers(map, scale);
  }

  private drawRooms(map: MapPayload): void {
    const { ctx } = this;
    const zones = this.view?.zones ?? {};
    for (const zone of map.zonas) {
      const explored = zones[zone.id]?.explored ?? false;
      const r = zone.rect;
      ctx.fillStyle = explored ? COLORS.explored : COLORS.unexplored;
      ctx.fillRect(r.x, r.z, r.ancho, r.fondo);
      // Furniture only in explored rooms: the layout of unseen rooms is part of the mystery.
      if (explored) {
        ctx.fillStyle = COLORS.furniture;
        for (const f of map.muebles) if (f.zona === zone.id) ctx.fillRect(f.rect.x, f.rect.z, f.rect.ancho, f.rect.fondo);
      }
      ctx.fillStyle = explored ? COLORS.label : COLORS.unexploredLabel;
      ctx.font = "0.55px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(explored ? zone.nombre : "???", r.x + r.ancho / 2, r.z + 0.3);
    }
  }

  private drawPlayers(map: MapPayload, scale: number): void {
    const { ctx } = this;
    const radius = Math.max(map.jugadorRadio, (MIN_DOT_PX * (devicePixelRatio || 1)) / scale);
    for (const [id, dot] of this.dots) {
      const color = dot.target.connected ? colorFor(id) : COLORS.offline;
      // Short wedge = where the flashlight points (public: everyone in the room sees it anyway).
      ctx.strokeStyle = color;
      ctx.lineWidth = radius * 0.35;
      ctx.beginPath();
      ctx.moveTo(dot.x, dot.z);
      ctx.lineTo(dot.x + Math.sin(dot.facing) * radius * 2.2, dot.z + Math.cos(dot.facing) * radius * 2.2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(dot.x, dot.z, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLORS.label;
      ctx.font = `${radius * 1.6}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(dot.target.name, dot.x, dot.z - radius * 1.3);
    }
  }
}

/** Bounding box of every room (the whole house). */
function bounds(map: MapPayload): RectView {
  const xs = map.zonas.flatMap((z) => [z.rect.x, z.rect.x + z.rect.ancho]);
  const zs = map.zonas.flatMap((z) => [z.rect.z, z.rect.z + z.rect.fondo]);
  const x = Math.min(...xs);
  const z = Math.min(...zs);
  return { x, z, ancho: Math.max(...xs) - x, fondo: Math.max(...zs) - z };
}

/** Stable color per player: same sessionId → same color for the whole game (also after reconnects). */
export function colorFor(sessionId: string): string {
  let hash = 0;
  for (const ch of sessionId) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length];
}
