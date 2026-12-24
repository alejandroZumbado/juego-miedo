import * as THREE from "three";
import { Mansion, WALL_HEIGHT } from "./mansion.ts";
import { FirstPersonView, MonsterActor } from "./monster.ts";
import { Avatars } from "./avatars.ts";
import { Lamps } from "./lamps.ts";
import { ScareFx } from "./scareFx.ts";
import { LivingProps } from "./props.ts";
import type { Quality } from "./quality.ts";
import type { MansionView, MapPayload, ScareEvent } from "../shared/types.ts";

// Camera above and slightly behind: pure 90° top-down hides wall height and looks flat.
const CAMERA_OFFSET = new THREE.Vector3(0, 9, 3.5);
// Meters of floor the camera should show across. In portrait the base offset shows only
// ~3.7 m (room cropped, noted in the prototype), so the camera backs off to fit this.
const MIN_VISIBLE_WIDTH = 6;
const MAX_ZOOM_OUT = 2;
const HEMI_INTENSITY = 1.1;
const MOON_INTENSITY = 0.6;
// Share of ambient + moon light left during a blackout: shapes barely readable.
// 0.25 rendered pure black (tone mapping crushes it), which reads as a crash (2026-12-02).
const BLACKOUT_FLOOR = 0.6;

/**
 * Renderer + scene + camera following your own avatar. Knows nothing about the network:
 * the phone feeds it the floor plan and public state, and reads back aim/position.
 */
export class World3D {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
  private readonly clock = new THREE.Clock();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ray = new THREE.Raycaster();
  private mansion: Mansion | null = null;
  private lamps: Lamps | null = null;
  private props: LivingProps | null = null;
  private avatars: Avatars | null = null;
  private readonly monster: MonsterActor;
  private readonly monsterEyes = new FirstPersonView();
  /** True while this phone steers the monster: the view moves into its head. */
  private asMonster = false;
  private lastView: MansionView | null = null;
  private cameraOffset = CAMERA_OFFSET.clone();
  private readonly scareFx = new ScareFx();
  // Kept to dim on a blackout. Not to zero: a fully black screen reads as a bug, not a scare.
  private hemi!: THREE.HemisphereLight;
  private moon!: THREE.DirectionalLight;

  constructor(
    container: HTMLElement,
    private readonly quality: Quality,
    private readonly mySessionId: string,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, quality.maxPixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // ACES keeps the flashlight hotspot from clipping; exposure lifted so textures don't read as mud.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.6;
    container.append(this.renderer.domElement);
    this.addLights();
    this.monster = new MonsterActor(this.scene);
    this.resize(container);
    new ResizeObserver(() => this.resize(container)).observe(container);
  }

  /**
   * Builds the house once; later "mapa" messages (reconnects) are ignored because the plan is static.
   * @throws if furniture models fail to load.
   */
  async setMap(map: MapPayload): Promise<void> {
    if (this.mansion) return;
    this.mansion = new Mansion(this.scene, map);
    this.lamps = new Lamps(this.scene, map.decoracion, this.quality.lampLights);
    this.props = new LivingProps(this.scene, map);
    this.avatars = new Avatars(this.scene, map.jugadorRadio, this.mySessionId, this.quality);
    // State may have arrived before the plan and won't change again in the lobby: use the last one.
    if (this.lastView) this.syncView(this.lastView);
    await this.mansion.loadFurniture();
  }

  syncView(view: MansionView): void {
    this.lastView = view;
    const myZone = view.players[this.mySessionId]?.zone;
    this.mansion?.setLockedDoors(view.lockedDoors);
    this.avatars?.sync(view.players, this.asMonster ? view.monster.zone : myZone);
    // From inside its head the body would cover the camera.
    this.monster.sync(view.monster, !this.asMonster && view.monster.zone === myZone);
  }

  setAsMonster(on: boolean): void {
    if (this.asMonster === on) return;
    this.asMonster = on;
    if (this.lastView) this.syncView(this.lastView);
  }

  setMonsterFacing(facing: number): void {
    this.monster.setFacingNow(facing);
  }

  setOwnFacing(facing: number): void {
    this.avatars?.own()?.setFacingNow(facing);
  }

  /** Floor point under a screen pixel (mouse aim), or null if the ray misses the floor. */
  floorPointAt(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    return this.ray.ray.intersectPlane(this.floorPlane, new THREE.Vector3());
  }

  /** Visual side of a scare: lights stutter (or die on "apagon") and nearby curtains blow. */
  scare(event: ScareEvent): void {
    this.scareFx.start(event.tipo, this.clock.elapsedTime);
    this.props?.gust(event.x, event.z);
  }

  /** Where you are looking from: your avatar, or the monster while you steer it. Ears stay in the body (phone/play.ts). */
  private viewerPosition(): THREE.Vector3 | null {
    return this.asMonster ? this.monster.root.position : this.ownPosition();
  }

  /** Rendered (interpolated) position of your avatar, or null before it exists. */
  ownPosition(): THREE.Vector3 | null {
    return this.avatars?.own()?.root.position ?? null;
  }

  /** Starts the render loop; `onFrame` runs first each frame (input, HUD). */
  start(onFrame: (dt: number) => void): void {
    this.renderer.setAnimationLoop(() => {
      // Clamp dt: a backgrounded tab returns with a huge delta.
      const dt = Math.min(this.clock.getDelta(), 0.1);
      onFrame(dt);
      const light = this.scareFx.level(this.clock.elapsedTime);
      this.avatars?.update(dt, this.clock.elapsedTime, light);
      this.monster.update(dt, this.clock.elapsedTime);
      this.mansion?.updateDoors(dt);
      const me = this.viewerPosition();
      this.lamps?.update(dt, this.clock.elapsedTime, me, light);
      this.props?.update(dt, this.clock.elapsedTime);
      const ambient = BLACKOUT_FLOOR + (1 - BLACKOUT_FLOOR) * light;
      this.hemi.intensity = HEMI_INTENSITY * ambient;
      this.moon.intensity = MOON_INTENSITY * ambient;
      if (this.asMonster) return this.renderAsMonster();
      if (me) {
        this.mansion?.updateCutaway(me.z, dt);
        this.camera.position.copy(me).add(this.cameraOffset);
        this.camera.lookAt(me);
      }
      this.renderer.render(this.scene, this.camera);
    });
  }

  private renderAsMonster(): void {
    this.mansion?.setWallHeight(WALL_HEIGHT);
    this.monsterEyes.setAspect(this.camera.aspect);
    this.monsterEyes.follow(this.monster.root, this.monster.distanceWalked);
    const restore = this.monsterEyes.applySight({ scene: this.scene, hemi: this.hemi, moon: this.moon });
    this.renderer.render(this.scene, this.monsterEyes.camera);
    restore();
  }

  /** Stops rendering and frees the GPU context (leaving a game, so a rejoin doesn't stack canvases). */
  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }

  private addLights(): void {
    this.scene.background = new THREE.Color(0x000000);
    // Dim ambient: enough to read shapes, dark enough that the flashlight and lamps matter.
    // 0.6 read as pitch black on rugs and dark woods (2026-12-02 review), hence 1.1.
    this.hemi = new THREE.HemisphereLight(0x46506a, 0x1c130c, HEMI_INTENSITY);
    this.scene.add(this.hemi);
    // Cold "moonlight" for readable furniture edges. No shadows: the flashlight is the only
    // shadow-casting light, which keeps low-end phones within budget.
    this.moon = new THREE.DirectionalLight(0x7f8fb8, MOON_INTENSITY);
    this.moon.position.set(-4, 6, -2);
    this.scene.add(this.moon);
  }

  private resize(container: HTMLElement): void {
    const width = container.clientWidth || innerWidth;
    const height = container.clientHeight || innerHeight;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // Visible width at the base offset ≈ 8 m × aspect (45° vertical FOV, ~9.7 m away).
    const zoomOut = THREE.MathUtils.clamp(MIN_VISIBLE_WIDTH / (8 * this.camera.aspect), 1, MAX_ZOOM_OUT);
    this.cameraOffset = CAMERA_OFFSET.clone().multiplyScalar(zoomOut);
  }
}
