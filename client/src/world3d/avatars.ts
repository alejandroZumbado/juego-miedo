import * as THREE from "three";
import type { Quality } from "./quality.ts";
import type { PlayerView } from "../shared/types.ts";
import { characterColor } from "../shared/characters.ts";
import { Figure } from "./figure.ts";

// Server ticks at 20 Hz; this per-second rate smooths those steps without visible lag (~0.1 s).
// Interpolation only, no client prediction (decision 2026-11-30: simpler, LAN latency is low).
const FOLLOW_RATE = 15;
// Farther than this = teleport/reconnect: snap instead of gliding across the house.
const SNAP_DISTANCE = 3;
const LIGHT_HEIGHT = 1.3; // flashlight held at chest height

/** One player's body. Only your own carries the flashlight (the one shadow-casting light). */
class Avatar {
  readonly root = new THREE.Group();
  private readonly figure: Figure;
  private readonly target = new THREE.Vector3();
  private readonly lastPosition = new THREE.Vector3();
  private targetFacing = 0;
  private readonly light: THREE.SpotLight | null = null;
  /** Character shown right now; it can change in the lobby. */
  character: string;
  /** TV extras (name tag, glow) painted for `character`; replaced when it changes. */
  decoration: THREE.Object3D | null = null;

  constructor(scene: THREE.Scene, radius: number, own: boolean, quality: Quality, player: PlayerView) {
    this.root.userData.shared = true;
    this.character = player.character;
    // Color = character (same on every screen), so the table can say "the purple one is Ana".
    this.figure = new Figure(characterColor(player), radius);
    this.root.add(this.figure.root);
    if (own) this.light = addFlashlight(this.root, quality);
    scene.add(this.root);
  }

  setCharacter(player: PlayerView): void {
    this.character = player.character;
    this.figure.setColor(characterColor(player));
  }

  setTarget(x: number, z: number, facing: number): void {
    const first = this.target.lengthSq() === 0 && this.root.position.lengthSq() === 0;
    this.target.set(x, 0, z);
    this.targetFacing = facing;
    if (first || this.root.position.distanceTo(this.target) > SNAP_DISTANCE) this.root.position.copy(this.target);
  }

  /** Own facing is applied locally at once: aiming the flashlight must feel instant. */
  setFacingNow(facing: number): void {
    this.targetFacing = facing;
    this.root.rotation.y = facing;
  }

  /** @param lightScale 0..1 from scares (blackout/stutter); 1 = normal. */
  update(dt: number, time: number, lightScale = 1): void {
    const blend = 1 - Math.exp(-FOLLOW_RATE * dt);
    this.lastPosition.copy(this.root.position);
    this.root.position.lerp(this.target, blend);
    this.figure.animate(dt, this.root.position.distanceTo(this.lastPosition));
    this.root.rotation.y += shortestAngle(this.root.rotation.y, this.targetFacing) * blend;
    if (this.light) {
      // Small random dimming: a cheap, believable "old flashlight" cue.
      const noise = Math.sin(time * 23) * Math.sin(time * 7.3);
      this.light.intensity = (noise > 0.97 ? 12 : 45) * lightScale;
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.figure.dispose();
    if (this.decoration) disposeTree(this.decoration);
  }
}

function addFlashlight(root: THREE.Group, quality: Quality): THREE.SpotLight {
  const light = new THREE.SpotLight(0xfff1d6, 45, 14, Math.PI / 5, 0.5, 2);
  light.position.set(0, LIGHT_HEIGHT, 0.25);
  light.castShadow = true;
  light.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  light.shadow.camera.near = 0.2;
  // Bias avoids shadow acne on the flat floor at grazing angles.
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = 0.02;
  light.target.position.set(0, 0, 3);
  root.add(light, light.target);
  return light;
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh | THREE.Sprite;
    if (!("isMesh" in mesh || "isSprite" in mesh)) return;
    mesh.geometry.dispose();
    const material = mesh.material as THREE.Material & { map?: THREE.Texture | null };
    material.map?.dispose();
    material.dispose();
  });
}

/** Signed difference b − a wrapped to (−π, π], so turning never takes the long way round. */
function shortestAngle(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/** Extras for a screen that shows the whole house (the TV) instead of one player's room. */
export interface SpectatorLook {
  /** Name tag, light… attached to the avatar. Called again if the player changes character. */
  decorate(sessionId: string, player: PlayerView): THREE.Object3D;
}

/**
 * Keeps one avatar per player in sync with the public state. Players in other rooms
 * are hidden: each phone only sees its own room (design rule; the TV sees everyone).
 */
export class Avatars {
  private readonly bySession = new Map<string, Avatar>();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly radius: number,
    private readonly mySessionId: string,
    private readonly quality: Quality,
    private readonly spectator?: SpectatorLook,
  ) {}

  /** @param viewerZone room being looked at; by default, your own. Ignored by spectators (they see everyone). */
  sync(players: Record<string, PlayerView>, viewerZone = players[this.mySessionId]?.zone): void {
    for (const [id, p] of Object.entries(players)) {
      let avatar = this.bySession.get(id);
      if (!avatar) {
        avatar = new Avatar(this.scene, this.radius, id === this.mySessionId, this.quality, p);
        this.decorate(id, avatar, p);
        this.bySession.set(id, avatar);
      } else if (avatar.character !== p.character) {
        avatar.setCharacter(p);
        this.decorate(id, avatar, p);
      }
      // Own facing is driven locally (see setFacingNow); only take the server's for others.
      const facing = id === this.mySessionId ? avatar.root.rotation.y : p.facing;
      avatar.setTarget(p.x, p.z, facing);
      avatar.root.visible = id === this.mySessionId || (p.connected && (!!this.spectator || p.zone === viewerZone));
    }
    for (const [id, avatar] of this.bySession) {
      if (players[id]) continue;
      avatar.dispose(this.scene);
      this.bySession.delete(id);
    }
  }

  private decorate(id: string, avatar: Avatar, player: PlayerView): void {
    if (!this.spectator) return;
    if (avatar.decoration) {
      avatar.root.remove(avatar.decoration);
      disposeTree(avatar.decoration);
    }
    avatar.decoration = this.spectator.decorate(id, player);
    avatar.root.add(avatar.decoration);
  }

  /** Your own avatar (undefined until the first state arrives). */
  own(): Avatar | undefined {
    return this.bySession.get(this.mySessionId);
  }

  /** @param lightScale scare multiplier for your flashlight (see ScareFx). */
  update(dt: number, time: number, lightScale = 1): void {
    for (const avatar of this.bySession.values()) avatar.update(dt, time, lightScale);
  }
}
