import * as THREE from "three";
import { Mansion } from "./mansion.ts";
import { Avatars } from "./avatars.ts";
import { Lamps } from "./lamps.ts";
import type { Quality } from "./quality.ts";
import type { MapPayload, PlayerView } from "../shared/types.ts";

// Camera above and slightly behind: pure 90° top-down hides wall height and looks flat.
const CAMERA_OFFSET = new THREE.Vector3(0, 9, 3.5);
// Meters of floor the camera should show across. In portrait the base offset shows only
// ~3.7 m (room cropped, noted in the prototype), so the camera backs off to fit this.
const MIN_VISIBLE_WIDTH = 6;
const MAX_ZOOM_OUT = 2;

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
  private avatars: Avatars | null = null;
  private lastPlayers: Record<string, PlayerView> | null = null;
  private cameraOffset = CAMERA_OFFSET.clone();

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
    this.avatars = new Avatars(this.scene, map.jugadorRadio, this.mySessionId, this.quality);
    // State may have arrived before the plan and won't change again in the lobby: use the last one.
    if (this.lastPlayers) this.avatars.sync(this.lastPlayers);
    await this.mansion.loadFurniture();
  }

  syncPlayers(players: Record<string, PlayerView>): void {
    this.lastPlayers = players;
    this.avatars?.sync(players);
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
      this.avatars?.update(dt, this.clock.elapsedTime);
      const me = this.ownPosition();
      this.lamps?.update(dt, this.clock.elapsedTime, me);
      if (me) {
        this.mansion?.updateCutaway(me.z, dt);
        this.camera.position.copy(me).add(this.cameraOffset);
        this.camera.lookAt(me);
      }
      this.renderer.render(this.scene, this.camera);
    });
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
    this.scene.add(new THREE.HemisphereLight(0x46506a, 0x1c130c, 1.1));
    // Cold "moonlight" for readable furniture edges. No shadows: the flashlight is the only
    // shadow-casting light, which keeps low-end phones within budget.
    const moon = new THREE.DirectionalLight(0x7f8fb8, 0.6);
    moon.position.set(-4, 6, -2);
    this.scene.add(moon);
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
