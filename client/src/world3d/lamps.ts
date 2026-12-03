import * as THREE from "three";
import type { MapPayload } from "../shared/types.ts";

/**
 * How a decor model emits light. Offsets are in the model's own frame (it faces +Z at giro 0),
 * measured from its base; heights come from tools/assets/dims.txt.
 */
interface Emitter {
  /** Flame/bulb height above the model's base. */
  flameY: number;
  /** Flame distance in front of the model (heater firebox); 0 = centered. */
  forward: number;
  color: number;
  /** Radius (m) of the faked light pool on the floor. */
  poolRadius: number;
  /** Halo sprite size (m). */
  haloSize: number;
}

const CANDLE = 0xffa24a;
const OIL = 0xffb766;
const FIRE = 0xff7a2e;

// Keyed by GLB file name (what the floor plan sends). Any other decor gives no light.
const EMITTERS: Record<string, Emitter> = {
  "wooden_candlestick.glb": { flameY: 0.24, forward: 0, color: CANDLE, poolRadius: 1.6, haloSize: 0.5 },
  "brass_candleholders.glb": { flameY: 0.8, forward: 0, color: CANDLE, poolRadius: 2.4, haloSize: 0.9 },
  "vintage_oil_lamp.glb": { flameY: 0.45, forward: 0, color: OIL, poolRadius: 2.2, haloSize: 0.8 },
  "Lantern_01.glb": { flameY: 0.15, forward: 0, color: OIL, poolRadius: 1.8, haloSize: 0.6 },
  "scandinavian_masonry_heater.glb": { flameY: 0.45, forward: 0.7, color: FIRE, poolRadius: 2.2, haloSize: 0.9 },
};

// Pools sit above rugs (RUG_LIFT 0.005 in mansion.ts) so they tint rugs too, never z-fight.
const POOL_LIFT = 0.01;
// Real point lights: range in meters and the intensity at full flicker. Decay 2 = physical falloff.
const REAL_LIGHT_RANGE = 4.5;
const REAL_LIGHT_INTENSITY = 3.5;
// Real lights are re-assigned to the nearest lamps this often (s): sorting every frame is waste.
const REASSIGN_EVERY = 0.25;

interface Lamp {
  position: THREE.Vector3;
  emitter: Emitter;
  halo: THREE.Sprite;
  pool: THREE.Mesh;
  /** Random phase so lamps don't flicker in sync (synced flicker reads as a bug). */
  phase: number;
  /** Last flicker value (0.75..1), reused by the real light that sits on this lamp. */
  flicker: number;
}

/**
 * Lamps, candles and fires of the house. Cheap by design for low-end phones:
 * every lamp gets an additive halo + a floor "light pool" (no lighting cost), and only
 * the `realLights` lamps nearest to the player get an actual PointLight so nearby
 * furniture and walls catch warm light. Light count is fixed: changing it would
 * recompile every shader.
 */
export class Lamps {
  private readonly lamps: Lamp[] = [];
  private readonly lights: THREE.PointLight[] = [];
  private readonly assigned: (Lamp | null)[] = [];
  private sinceReassign = Infinity;

  constructor(scene: THREE.Scene, decor: MapPayload["decoracion"], realLights: number) {
    const glow = radialTexture();
    for (const d of decor) {
      const emitter = EMITTERS[d.archivo];
      if (emitter) this.lamps.push(makeLamp(scene, d, emitter, glow));
    }
    for (let i = 0; i < Math.min(realLights, this.lamps.length); i++) {
      // No shadows: the flashlight is the only shadow caster (budget decision in world.ts).
      const light = new THREE.PointLight(0xffffff, 0, REAL_LIGHT_RANGE, 2);
      scene.add(light);
      this.lights.push(light);
      this.assigned.push(null);
    }
  }

  /**
   * Flicker every lamp; move the real lights to the lamps nearest `viewer`. Call every frame.
   * @param scale scare multiplier (0 = blackout, see ScareFx); 1 = normal.
   */
  update(dt: number, time: number, viewer: THREE.Vector3 | null, scale = 1): void {
    for (const lamp of this.lamps) {
      lamp.flicker = flicker(time, lamp.phase) * scale;
      (lamp.halo.material as THREE.SpriteMaterial).opacity = lamp.flicker;
      lamp.halo.scale.setScalar(lamp.emitter.haloSize * (0.92 + 0.08 * lamp.flicker));
      (lamp.pool.material as THREE.MeshBasicMaterial).opacity = (0.55 + 0.45 * lamp.flicker) * scale;
    }
    this.sinceReassign += dt;
    if (viewer && this.sinceReassign >= REASSIGN_EVERY) {
      this.sinceReassign = 0;
      this.assignNearest(viewer);
    }
    this.lights.forEach((light, i) => {
      const lamp = this.assigned[i];
      light.intensity = lamp ? REAL_LIGHT_INTENSITY * lamp.flicker : 0;
    });
  }

  private assignNearest(viewer: THREE.Vector3): void {
    const nearest = [...this.lamps]
      .sort((a, b) => a.position.distanceToSquared(viewer) - b.position.distanceToSquared(viewer))
      .slice(0, this.lights.length);
    nearest.forEach((lamp, i) => {
      this.assigned[i] = lamp;
      this.lights[i].color.setHex(lamp.emitter.color);
      this.lights[i].position.copy(lamp.position);
    });
  }
}

function makeLamp(scene: THREE.Scene, d: MapPayload["decoracion"][number], emitter: Emitter, glow: THREE.Texture): Lamp {
  const giro = THREE.MathUtils.degToRad(d.giro);
  const position = new THREE.Vector3(
    d.x + Math.sin(giro) * emitter.forward,
    d.y + emitter.flameY,
    d.z + Math.cos(giro) * emitter.forward,
  );
  const additive = { map: glow, color: emitter.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  const halo = new THREE.Sprite(new THREE.SpriteMaterial(additive));
  halo.position.copy(position);
  scene.add(halo);

  // Light pool = flat additive disc on the floor: furniture above it hides it through the depth
  // test, so it reads as light landing on open floor only.
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(additive));
  pool.rotation.x = -Math.PI / 2;
  pool.scale.setScalar(emitter.poolRadius * 2);
  pool.position.set(position.x, POOL_LIFT, position.z);
  scene.add(pool);

  return { position, emitter, halo, pool, phase: Math.random() * 100, flicker: 1 };
}

/** Candle-like flicker in 0.75..1: two incommensurate sines plus a rare quick dip. */
function flicker(time: number, phase: number): number {
  const t = time + phase;
  const wobble = 0.5 + 0.25 * Math.sin(t * 8.1) + 0.25 * Math.sin(t * 13.7 + 1.3);
  const dip = Math.sin(t * 2.3) > 0.985 ? 0.6 : 1;
  return (0.75 + 0.25 * wobble) * dip;
}

/** Soft white radial gradient shared by every halo and pool (tinted per lamp via `color`). */
function radialTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  // Only fails if the browser has no 2D canvas at all; the game can't run there anyway.
  if (!ctx) throw new Error("Canvas 2D no disponible: no se pueden dibujar las luces");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,0.9)");
  g.addColorStop(0.25, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
