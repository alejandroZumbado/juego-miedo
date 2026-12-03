import * as THREE from "three";

const FONT_PX = 64;
const PADDING_PX = 18;
const GLOW_RADIUS = 0.75;
// Flashlight shown on the floor: same spread as the phone's real one (world3d/avatars.ts).
const BEAM_LENGTH = 2.8;
const BEAM_HALF_ANGLE = Math.PI / 6;

interface TextStyle {
  /** Height in meters. */
  height: number;
  color: string;
  /** Plate behind the text; without it, the text gets a dark outline to stay readable on any floor. */
  background?: string;
}

/** Text that always faces the camera and is never hidden by furniture. */
export function textSprite(text: string, { height, color, background }: TextStyle): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible: no se pueden dibujar los nombres.");
  const font = `600 ${FONT_PX}px Grenze, Georgia, serif`;
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 2 * PADDING_PX;
  canvas.height = FONT_PX + 2 * PADDING_PX;
  ctx.font = font; // Resizing a canvas resets its state.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (background) {
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 8);
    ctx.fill();
  } else {
    ctx.strokeStyle = "rgb(0 0 0 / 0.85)";
    ctx.lineWidth = 12;
    ctx.lineJoin = "round";
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // toneMapped off: UI colors must match the panels next to them.
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, toneMapped: false, fog: false }));
  sprite.scale.set((height * canvas.width) / canvas.height, height, 1);
  sprite.renderOrder = 10;
  return sprite;
}

const TRAIL_COLOR = 0xff3b24;
const TRAIL_MARKS = 40;
const TRAIL_STEP = 0.45; // meters between marks

/** Red glow under the monster plus a fading trail of where it has walked, so the sofa can follow it. */
export class MonsterTrail {
  readonly root = new THREE.Group();
  private readonly glow: THREE.Mesh;
  private readonly marks: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
  private next = 0;
  private readonly last = new THREE.Vector3(Infinity, 0, Infinity);

  constructor() {
    this.root.position.y = 0.04;
    this.glow = this.disc(new THREE.RingGeometry(0.5, 0.85, 32), 1);
    const dot = new THREE.CircleGeometry(0.13, 12);
    for (let i = 0; i < TRAIL_MARKS; i++) this.marks.push(this.disc(dot, 0));
  }

  update(monster: THREE.Object3D, active: boolean): void {
    this.root.visible = active;
    if (!active) {
      // Back to "never placed": the next visit must not inherit this trail.
      for (const mark of this.marks) mark.position.set(0, 0, 0);
      this.last.set(Infinity, 0, Infinity);
      return;
    }
    const { x, z } = monster.position;
    this.glow.position.set(x, 0, z);
    if (Math.hypot(x - this.last.x, z - this.last.z) < TRAIL_STEP) return;
    this.last.set(x, 0, z);
    this.marks[this.next].position.set(x, 0, z);
    this.next = (this.next + 1) % TRAIL_MARKS;
    // `next` is now the oldest mark: the faintest.
    this.marks.forEach((mark, i) => {
      const age = (i - this.next + TRAIL_MARKS) % TRAIL_MARKS;
      // Marks never placed sit at the world's origin: keep them invisible.
      mark.material.opacity = mark.position.lengthSq() > 0 ? (0.9 * (age + 1)) / TRAIL_MARKS : 0;
    });
  }

  private disc<G extends THREE.BufferGeometry>(geometry: G, opacity: number): THREE.Mesh<G, THREE.MeshBasicMaterial> {
    const material = new THREE.MeshBasicMaterial({ color: TRAIL_COLOR, opacity, transparent: true, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    this.root.add(mesh);
    return mesh;
  }
}

/** Colored ring under a player plus their flashlight beam on the floor. Additive: no lighting cost. */
export function floorGlow(color: string): THREE.Object3D {
  const group = new THREE.Group();
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const ring = new THREE.Mesh(new THREE.RingGeometry(GLOW_RADIUS * 0.62, GLOW_RADIUS, 32), new THREE.MeshBasicMaterial({ color, ...additive }));
  ring.rotation.x = -Math.PI / 2;

  // A slice of a circle, bright at the player and black (= invisible) at the far edge.
  const slice = new THREE.CircleGeometry(BEAM_LENGTH, 12, Math.PI / 2 - BEAM_HALF_ANGLE, 2 * BEAM_HALF_ANGLE);
  const colors = new Float32Array(slice.getAttribute("position").count * 3);
  colors.set([0.75, 0.62, 0.4]); // Vertex 0 is the center.
  slice.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const beam = new THREE.Mesh(slice, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, ...additive }));
  // The slice points to +Y; lay it down pointing to +Z, where bodies face.
  beam.rotation.x = Math.PI / 2;

  group.add(ring, beam);
  group.position.y = 0.03;
  return group;
}
