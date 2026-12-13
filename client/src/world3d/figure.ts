import * as THREE from "three";

// Proportions in meters for a ~1.7 m adult. The cenital camera mostly sees head, shoulders
// and coat, so those (and the sleeves) carry the character color; legs stay dark.
const HIP_HEIGHT = 0.82;
const LEG_LENGTH = 0.72;
const TORSO_HEIGHT = 0.62;
const HEAD_RADIUS = 0.12;
// Full stride per meter walked; a radian of swing per step reads as walking from above.
const STRIDE_PER_METER = 5.2;
const MAX_SWING = 0.55;
// Below this speed (m/s) the figure eases back to standing instead of moon-walking.
const IDLE_SPEED = 0.15;
const SETTLE_RATE = 10;

const SKIN = 0xc9a58a;
const DARK_CLOTH = 0x1d1d22;

/**
 * Procedural human figure, the stand-in for a rigged GLB character (docs/PROPUESTA-JUEGO-COMPLETO.md,
 * bloque 1). Zero download and cheap on low-end phones: ~10 meshes, 2 shared materials + 1 accent.
 * To swap in a real model later, keep this class's API (root, setColor, animate, dispose).
 * Faces +Z, feet at y = 0.
 */
export class Figure {
  readonly root = new THREE.Group();
  private readonly accent: THREE.MeshStandardMaterial;
  private readonly legs: THREE.Object3D[] = [];
  private readonly arms: THREE.Object3D[] = [];
  private phase = 0;
  private swing = 0;

  constructor(color: string, radius: number) {
    // The body must fit the server's collision circle, or it would clip into walls it "touches".
    const width = Math.min(1, radius / 0.3);
    this.accent = new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
    const cloth = new THREE.MeshStandardMaterial({ color: DARK_CLOTH, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.6 });

    for (const side of [-1, 1]) {
      this.legs.push(this.limb(cloth, 0.065 * width, LEG_LENGTH, side * 0.1 * width, HIP_HEIGHT));
      this.arms.push(this.limb(this.accent, 0.055 * width, 0.58, side * 0.29 * width, HIP_HEIGHT + TORSO_HEIGHT - 0.04));
    }
    // Long coat: a slightly flared cylinder in the character color, the part you see from above.
    const coat = this.part(new THREE.CylinderGeometry(0.2 * width, 0.25 * width, TORSO_HEIGHT + 0.25, 14), this.accent);
    coat.position.y = HIP_HEIGHT + TORSO_HEIGHT / 2 - 0.12;
    const shoulders = this.part(new THREE.SphereGeometry(0.3 * width, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.accent);
    // Wide, flat shoulders: from the cenital camera they are what makes it read as a person.
    shoulders.scale.set(1, 0.4, 0.62);
    shoulders.position.y = HIP_HEIGHT + TORSO_HEIGHT;
    const neck = this.part(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 8), skin);
    neck.position.y = HIP_HEIGHT + TORSO_HEIGHT + 0.08;
    const head = this.part(new THREE.SphereGeometry(HEAD_RADIUS, 16, 12), skin);
    head.position.y = HIP_HEIGHT + TORSO_HEIGHT + 0.08 + HEAD_RADIUS;
    // Dark hair on the back half of the head: the skin left showing points where the figure faces.
    const hair = this.part(new THREE.SphereGeometry(HEAD_RADIUS * 1.06, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), cloth);
    hair.position.copy(head.position);
    hair.rotation.x = -Math.PI / 2.6;
  }

  setColor(color: string): void {
    this.accent.color.set(color);
  }

  /**
   * Swings arms and legs from how far the body actually moved this frame (interpolated position),
   * so the gait matches what you see, also for other players whose speed we never receive.
   * @param distance meters moved since last frame.
   */
  animate(dt: number, distance: number): void {
    const speed = dt > 0 ? distance / dt : 0;
    this.phase += distance * STRIDE_PER_METER;
    const target = speed > IDLE_SPEED ? MAX_SWING : 0;
    this.swing += (target - this.swing) * (1 - Math.exp(-SETTLE_RATE * dt));
    const angle = Math.sin(this.phase) * this.swing;
    // Opposite arm and leg go forward together, like a real gait.
    this.legs[0].rotation.x = angle;
    this.legs[1].rotation.x = -angle;
    this.arms[0].rotation.x = -angle * 0.8;
    this.arms[1].rotation.x = angle * 0.8;
  }

  dispose(): void {
    const materials = new Set<THREE.Material>();
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      materials.add(mesh.material as THREE.Material);
    });
    for (const m of materials) m.dispose();
  }

  private part(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = this.root): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /** A limb hanging from a pivot at `y`: rotating the pivot swings it like a hip or shoulder. */
  private limb(material: THREE.Material, radius: number, length: number, x: number, y: number): THREE.Object3D {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    this.root.add(pivot);
    const mesh = this.part(new THREE.CapsuleGeometry(radius, length - 2 * radius, 4, 8), material, pivot);
    mesh.position.y = -length / 2;
    return pivot;
  }
}
