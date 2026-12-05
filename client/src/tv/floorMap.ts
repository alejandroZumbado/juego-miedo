import type { MansionView, MapPayload, PlayerView, RectView } from "../shared/types.ts";

// Same smoothing as the phone avatars (world3d/avatars.ts): hides the server's 20 Hz steps.
const FOLLOW_RATE = 15;
const SNAP_DISTANCE = 3;
const PADDING_PX = 24;
// Dots must stay visible from the sofa even if the real 0.3 m radius maps to a few pixels.
const MIN_DOT_PX = 8;
// Distinct, dark-background-friendly hues; picked by arrival order (see colorFor).
const PALETTE = ["#e07a5f", "#81b29a", "#f2cc8f", "#6d9dc5", "#c77dff", "#ff8fab", "#90be6d", "#f1f1f1", "#4cc9f0", "#ffe600"];
const COLORS = {
  background: "#111c18",
  explored: "#2b443b",
  unexplored: "#17251f",
  furniture: "#46655a",
  wall: "#c9a252",
  lockedDoor: "#8f2d2d",
  label: "#efe6d0",
  unexploredLabel: "#7d9186",
  offline: "#7d9186",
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
    ctx.fillStyle = COLORS.lockedDoor;
    for (const { id, hoja } of map.puertas) {
      if (hoja && this.view?.lockedDoors.includes(id)) ctx.fillRect(hoja.x, hoja.z, hoja.ancho, hoja.fondo);
    }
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
      ctx.font = "600 1.1px Grenze, Georgia, serif";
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
      ctx.font = `600 ${radius * 1.8}px Grenze, Georgia, serif`;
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

/** Stable color per player: same sessionId → same color, also after reconnects. */
export function colorFor(sessionId: string): string {
  // By arrival order, not a hash of the id: two players with the same color can't be told apart.
  if (!arrival.has(sessionId)) arrival.set(sessionId, arrival.size);
  return PALETTE[arrival.get(sessionId)! % PALETTE.length];
}
const arrival = new Map<string, number>();
