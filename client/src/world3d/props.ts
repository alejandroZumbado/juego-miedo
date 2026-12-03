import * as THREE from "three";
import type { AmbienceType, MapPayload } from "../shared/types.ts";

// ---------- curtains ----------
const CURTAIN_TOP = 2.6; // rod height (walls are 2.8 m)
const CURTAIN_HEIGHT = 2.3;
// Grid density: enough for soft folds, few enough vertices to animate on the CPU on phones.
const CURTAIN_SEG_X = 16;
const CURTAIN_SEG_Y = 10;
// Pleats: fixed waves across the width (m of depth, waves per meter).
const PLEAT_DEPTH = 0.04;
const PLEATS_PER_METER = 5;
// Idle sway at the hem (m). Rooms with wind ("viento") sway several times more.
const SWAY_CALM = 0.015;
const SWAY_WINDY = 0.07;
// A scare nearby blows the curtains this hard, then it fades at GUST_DECAY per second.
const GUST_STRENGTH = 0.18;
const GUST_DECAY = 1.2;
const GUST_RADIUS = 8;

// ---------- pendulum ----------
const CLOCK_FILE = "vintage_grandfather_clock_01.glb";
// The Poly Haven clock has no pendulum (closed case), so one hangs in front of the lower case.
// Offsets measured from the GLB bounds (case front at z = 0.213, dial from 1.56 m up).
const PENDULUM_PIVOT_Y = 1.45;
const PENDULUM_FRONT = 0.23;
const PENDULUM_LENGTH = 0.6;
const PENDULUM_SWING = 0.14; // radians
// 2 s per full swing = one beat per second, same as the "reloj" ambience tick.
const PENDULUM_PERIOD = 2;

interface Curtain {
  mesh: THREE.Mesh;
  base: Float32Array;
  center: THREE.Vector3;
  sway: number;
  phase: number;
  gust: number;
}

/**
 * Small moving things that keep the house from looking frozen (fase 2 "viva"):
 * cloth curtains that breathe and blow on scares, and grandfather clock pendulums.
 */
export class LivingProps {
  private readonly curtains: Curtain[] = [];
  private readonly pendulums: { pivot: THREE.Group; phase: number }[] = [];

  constructor(scene: THREE.Scene, map: MapPayload) {
    const ambience = new Map<string, AmbienceType>(map.zonas.map((z) => [z.id, z.ambiente]));
    const cloth = new THREE.MeshStandardMaterial({ color: 0x5a161b, roughness: 0.92, side: THREE.DoubleSide });
    const brass = new THREE.MeshStandardMaterial({ color: 0xb08d4a, metalness: 1, roughness: 0.35 });
    for (const c of map.cortinas) {
      const windy = ambience.get(c.zona) === "viento";
      this.curtains.push(makeCurtain(scene, c, cloth, brass, windy ? SWAY_WINDY : SWAY_CALM));
    }
    for (const d of map.decoracion) {
      if (d.archivo === CLOCK_FILE) this.pendulums.push({ pivot: makePendulum(scene, d, brass), phase: Math.random() * PENDULUM_PERIOD });
    }
  }

  /** Blows the curtains near a scare (they react even when nobody looks at them). */
  gust(x: number, z: number): void {
    for (const c of this.curtains) {
      if (Math.hypot(c.center.x - x, c.center.z - z) < GUST_RADIUS) c.gust = GUST_STRENGTH;
    }
  }

  update(dt: number, time: number): void {
    for (const p of this.pendulums) p.pivot.rotation.z = PENDULUM_SWING * Math.sin(((time + p.phase) / PENDULUM_PERIOD) * Math.PI * 2);
    for (const c of this.curtains) {
      c.gust *= Math.exp(-GUST_DECAY * dt);
      animateCurtain(c, time);
    }
  }
}

function makeCurtain(
  scene: THREE.Scene,
  c: MapPayload["cortinas"][number],
  cloth: THREE.Material,
  brass: THREE.Material,
  sway: number,
): Curtain {
  const geometry = new THREE.PlaneGeometry(c.ancho, CURTAIN_HEIGHT, CURTAIN_SEG_X, CURTAIN_SEG_Y);
  // Origin at the top edge: the cloth hangs down from the rod, so sway grows toward the hem.
  geometry.translate(0, -CURTAIN_HEIGHT / 2, 0);
  const mesh = new THREE.Mesh(geometry, cloth);
  const group = new THREE.Group();
  group.position.set(c.x, CURTAIN_TOP, c.z);
  group.rotation.y = THREE.MathUtils.degToRad(c.giro);
  // A thin gap from the wall so pleats never poke through it.
  mesh.position.z = PLEAT_DEPTH + 0.02;
  group.add(mesh);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, c.ancho + 0.2, 8), brass);
  rod.rotation.z = Math.PI / 2;
  rod.position.z = PLEAT_DEPTH + 0.02;
  group.add(rod);
  scene.add(group);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  return {
    mesh,
    base: Float32Array.from(position.array as Float32Array),
    center: new THREE.Vector3(c.x, 0, c.z),
    sway,
    phase: Math.random() * 10,
    gust: 0,
  };
}

/** Pleats + a slow travelling wave whose amplitude grows with the drop (top is pinned to the rod). */
function animateCurtain(c: Curtain, time: number): void {
  const position = c.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
  const amp = c.sway + c.gust;
  const t = time + c.phase;
  for (let i = 0; i < position.count; i++) {
    const x = c.base[i * 3];
    const y = c.base[i * 3 + 1];
    const drop = Math.pow(-y / CURTAIN_HEIGHT, 1.5); // 0 at the rod, 1 at the hem
    const pleat = PLEAT_DEPTH * Math.sin(x * PLEATS_PER_METER * Math.PI * 2);
    const wave = Math.sin(t * 1.3 + x * 2.1) * 0.7 + Math.sin(t * 2.9 + x * 4.3) * 0.3;
    position.setZ(i, pleat + amp * drop * wave);
  }
  position.needsUpdate = true;
  c.mesh.geometry.computeVertexNormals();
}

function makePendulum(scene: THREE.Scene, d: MapPayload["decoracion"][number], brass: THREE.Material): THREE.Group {
  const clock = new THREE.Group();
  clock.position.set(d.x, d.y, d.z);
  clock.rotation.y = THREE.MathUtils.degToRad(d.giro);
  const pivot = new THREE.Group();
  pivot.position.set(0, PENDULUM_PIVOT_Y, PENDULUM_FRONT);
  const rod = new THREE.Mesh(new THREE.BoxGeometry(0.015, PENDULUM_LENGTH, 0.01), brass);
  rod.position.y = -PENDULUM_LENGTH / 2;
  const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.015, 20), brass);
  bob.rotation.x = Math.PI / 2; // disc faces the room
  bob.position.y = -PENDULUM_LENGTH;
  pivot.add(rod, bob);
  clock.add(pivot);
  scene.add(clock);
  return pivot;
}
