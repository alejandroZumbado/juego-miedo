import * as THREE from "three";
import { ROOM } from "./room.ts";
import type { Quality } from "../world3d/quality.ts";

const RADIUS = 0.3;
const SPEED = 2.2; // m/s: brisk walk; running comes later as a game mechanic.
const LIGHT_HEIGHT = 1.3; // flashlight held at chest height

/** The player body plus the flashlight, the only real light in the room (horror = darkness). */
export class Player {
  readonly root = new THREE.Group();
  /** Facing angle on the floor plane (radians, 0 = +Z). */
  private facing = 0;
  private readonly light: THREE.SpotLight;

  constructor(scene: THREE.Scene, quality: Quality) {
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(RADIUS, 1.0, 4, 12),
      // Placeholder body until there's a character model; light enough to see in the dark.
      new THREE.MeshStandardMaterial({ color: 0x6b7380, roughness: 0.8 }),
    );
    body.position.y = 0.8;
    body.castShadow = true;
    this.root.add(body);

    this.light = new THREE.SpotLight(0xfff1d6, 45, 14, Math.PI / 5, 0.5, 2);
    this.light.position.set(0, LIGHT_HEIGHT, 0.25);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.light.shadow.camera.near = 0.2;
    // Bias avoids shadow acne on the flat floor at grazing angles.
    this.light.shadow.bias = -0.0005;
    this.light.shadow.normalBias = 0.02;
    this.root.add(this.light, this.light.target);
    this.light.target.position.set(0, 0, 3);
    scene.add(this.root);
  }

  /** Turn the flashlight toward a floor point (mouse aim). */
  aimAt(point: THREE.Vector3): void {
    this.facing = Math.atan2(point.x - this.root.position.x, point.z - this.root.position.z);
  }

  /**
   * Move by an input direction (x/z in -1..1), sliding along walls and furniture.
   * With no aim input (touch), the flashlight follows the walking direction.
   */
  move(dir: THREE.Vector2, dt: number, obstacles: THREE.Box3[], faceMovement: boolean): void {
    if (dir.lengthSq() > 0.0001) {
      if (faceMovement) this.facing = Math.atan2(dir.x, dir.y);
      const step = Math.min(dir.length(), 1) * SPEED * dt;
      const n = dir.clone().normalize();
      // Axis-separated moves = sliding along obstacles instead of sticking to them.
      this.tryAxis("x", n.x * step, obstacles);
      this.tryAxis("z", n.y * step, obstacles);
    }
    this.root.rotation.y = this.facing;
  }

  /** Small random dimming: a cheap, believable "old flashlight" cue. */
  flicker(time: number): void {
    const noise = Math.sin(time * 23) * Math.sin(time * 7.3);
    this.light.intensity = noise > 0.97 ? 12 : 45;
  }

  private tryAxis(axis: "x" | "z", delta: number, obstacles: THREE.Box3[]): void {
    const p = this.root.position;
    const old = p[axis];
    p[axis] += delta;
    const halfW = ROOM.width / 2 - RADIUS;
    const halfD = ROOM.depth / 2 - RADIUS;
    p.x = THREE.MathUtils.clamp(p.x, -halfW, halfW);
    p.z = THREE.MathUtils.clamp(p.z, -halfD, halfD);
    if (obstacles.some((b) => this.hits(b))) p[axis] = old;
  }

  private hits(b: THREE.Box3): boolean {
    const { x, z } = this.root.position;
    return x > b.min.x - RADIUS && x < b.max.x + RADIUS && z > b.min.z - RADIUS && z < b.max.z + RADIUS;
  }
}
