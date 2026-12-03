import * as THREE from "three";
import type { MonsterView } from "../shared/types.ts";

// Same smoothing as avatars: hides the server's 20 Hz steps.
const FOLLOW_RATE = 12;
const SNAP_DISTANCE = 3;
const EYE_HEIGHT = 1.95;
// Head sway per meter walked: sells the weight of the steps without making anyone dizzy on a TV.
const BOB_PER_METER = 4.2;
const BOB_HEIGHT = 0.045;
const BOB_ROLL = 0.012;
// Fog distance (m) that no camera reaches: "no fog" without removing it.
const CLEAR_AIR = 1000;

/**
 * The monster's body: tall, hooded, with arms that are too long. Built from code so it needs no
 * download; to use a real model, load the GLB here and add it to `root` (facing +Z).
 */
export class MonsterActor {
  readonly root = new THREE.Group();
  private readonly arms: THREE.Group[] = [];
  private readonly target = new THREE.Vector3();
  private targetFacing = 0;
  private walked = 0;
  private placed = false;

  constructor(scene: THREE.Scene) {
    // Not part of any room: the TV hides unexplored rooms, never the monster (see tv/stage.ts).
    this.root.userData.shared = true;
    this.root.visible = false;
    this.buildBody();
    scene.add(this.root);
  }

  /** @param visible false = it's in the house but this viewer shouldn't see it. */
  sync(view: MonsterView, visible: boolean): void {
    this.target.set(view.x, 0, view.z);
    this.targetFacing = view.facing;
    this.root.visible = view.active && visible;
    if (!this.placed || this.root.position.distanceTo(this.target) > SNAP_DISTANCE) this.root.position.copy(this.target);
    this.placed = view.active;
  }

  /** Whoever steers it turns at once, without waiting for the server. */
  setFacingNow(facing: number): void {
    this.targetFacing = facing;
    this.root.rotation.y = facing;
  }

  /** Meters walked so far: drives the arms and the first-person head sway. */
  get distanceWalked(): number {
    return this.walked;
  }

  update(dt: number, time: number): void {
    const blend = 1 - Math.exp(-FOLLOW_RATE * dt);
    const before = this.root.position.clone();
    this.root.position.lerp(this.target, blend);
    this.walked += before.distanceTo(this.root.position);
    const turn = this.targetFacing - this.root.rotation.y;
    this.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
    this.arms.forEach((arm, i) => {
      arm.rotation.x = -0.25 + Math.sin(this.walked * 2.6 + i * Math.PI) * 0.35 + Math.sin(time * 1.3 + i) * 0.04;
    });
  }

  private buildBody(): void {
    const cloth = new THREE.MeshStandardMaterial({ color: 0x15100f, roughness: 1, side: THREE.DoubleSide });
    const skin = new THREE.MeshStandardMaterial({ color: 0x9a8f84, roughness: 0.7 });
    const profile = [[0.46, 0], [0.34, 0.5], [0.25, 1.1], [0.3, 1.5], [0.2, 1.7], [0.21, 1.9], [0.14, 2.1], [0.01, 2.2]];
    const robe = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 18);
    roughen(robe);
    this.add(robe, cloth, 0, 0, 0);
    // Face sunk in the hood; eyes glow a little so it reads in a dark room.
    const face = this.add(new THREE.SphereGeometry(0.13, 16, 12), skin, 0, 1.86, 0.13);
    face.scale.set(0.85, 1.35, 0.8);
    const glow = new THREE.MeshBasicMaterial({ color: 0xff5a3c });
    for (const side of [-1, 1]) {
      this.add(new THREE.SphereGeometry(0.018, 8, 8), glow, side * 0.045, 1.9, 0.235);
      const arm = new THREE.Group();
      arm.position.set(side * 0.3, 1.5, 0);
      arm.rotation.z = side * 0.12;
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.75, 4, 8), cloth);
      sleeve.position.y = -0.4;
      const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.4, 4, 8), skin);
      hand.position.y = -1;
      sleeve.castShadow = hand.castShadow = true;
      arm.add(sleeve, hand);
      this.arms.push(arm);
      this.root.add(arm);
    }
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    this.root.add(mesh);
    return mesh;
  }
}

/** Uneven folds: a perfect lathe looks like a chess piece. */
function roughen(geometry: THREE.BufferGeometry): void {
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getX(i), p.getZ(i));
    const fold = 1 + 0.12 * Math.sin(angle * 7) * Math.max(0, 1 - p.getY(i) / 1.8);
    p.setXYZ(i, p.getX(i) * fold, p.getY(i), p.getZ(i) * fold);
  }
  geometry.computeVertexNormals();
}

/** Scene lights the monster's sight tints (same objects the normal view uses). */
export interface SceneMood {
  scene: THREE.Scene;
  hemi: THREE.HemisphereLight;
  moon: THREE.DirectionalLight;
}

/**
 * First-person view from the monster: camera + its way of seeing (reddish, short-sighted).
 * Used by the traitor's phone and by the TV. Reusable for anything else that walks:
 * it only needs the `root` to follow and the meters walked.
 */
export class FirstPersonView {
  readonly camera = new THREE.PerspectiveCamera(74, 1, 0.12, 30);

  follow(root: THREE.Object3D, walked: number): void {
    const step = walked * BOB_PER_METER;
    const facing = root.rotation.y;
    this.camera.position.set(
      // Slightly ahead of the body's center, so its own hood never shows.
      root.position.x + Math.sin(facing) * 0.15,
      EYE_HEIGHT + Math.sin(step * 2) * BOB_HEIGHT,
      root.position.z + Math.cos(facing) * 0.15,
    );
    // Cameras look down -Z; bodies face +Z. Tilted a bit down: victims are shorter.
    this.camera.rotation.set(-0.12, facing + Math.PI, Math.sin(step) * BOB_ROLL, "YXZ");
  }

  setAspect(aspect: number): void {
    if (Math.abs(this.camera.aspect - aspect) < 1e-3) return;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Tints the scene for one render. @returns undo, for viewers that also draw the normal view. */
  applySight({ scene, hemi, moon }: SceneMood): () => void {
    const before = { hemi: hemi.intensity, color: hemi.color.getHex(), ground: hemi.groundColor.getHex(), moon: moon.intensity };
    // Reuse the scene's fog object: swapping it makes three.js re-check every material each frame.
    const fog = (scene.fog ??= new THREE.Fog(0x000000, CLEAR_AIR, CLEAR_AIR + 1)) as THREE.Fog;
    fog.color.setHex(0x120403);
    fog.near = 1.5;
    fog.far = 10;
    hemi.intensity = 2.6;
    hemi.color.setHex(0xc9644a);
    hemi.groundColor.setHex(0x3a1410);
    moon.intensity = 0.25;
    return () => {
      hemi.intensity = before.hemi;
      hemi.color.setHex(before.color);
      hemi.groundColor.setHex(before.ground);
      moon.intensity = before.moon;
      fog.near = CLEAR_AIR;
      fog.far = CLEAR_AIR + 1;
    };
  }
}
