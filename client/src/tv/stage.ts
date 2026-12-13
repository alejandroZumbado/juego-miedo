import * as THREE from "three";
import type { PlayerView } from "../shared/types.ts";
import { Avatars } from "../world3d/avatars.ts";
import { Lamps } from "../world3d/lamps.ts";
import { Mansion, WALL_HEIGHT } from "../world3d/mansion.ts";
import { FirstPersonView, MonsterActor } from "../world3d/monster.ts";
import { LivingProps } from "../world3d/props.ts";
import type { Quality } from "../world3d/quality.ts";
import { characterColor } from "../shared/characters.ts";
import { MonsterTrail, floorGlow, textSprite } from "./markers.ts";
import type { MansionView, MapPayload } from "../shared/types.ts";

// Dollhouse view: walls low enough to see every room, high enough to read as walls.
const DOLLHOUSE_WALL = 0.9;
const HOUSE_FOV = 32;
// Where the camera sits relative to what it looks at (normalized): mostly above, a bit south.
const CAMERA_DIRECTION = new THREE.Vector3(0, 1, 0.55).normalize();
const FRAME_MARGIN = 1.2; // meters around the explored rooms
const FRAME_RATE = 1.6; // camera glide per second when the framing changes
const LAMP_LIGHTS = 6; // the TV can afford more real lights than a phone
const SHADOW_EVERY = 3; // frames between shadow updates: only small figures move

// Layers: 0 = always; 1 = only the dollhouse view (labels, covers, the monster's own body);
// from ROOM_LAYER on, one per room, so unexplored rooms are simply not drawn.
const HOUSE_ONLY = 1;
const ROOM_LAYER = 2;
const MAX_ROOMS = 32 - ROOM_LAYER;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The TV's 3D house: every explored room from above, plus what the monster sees. Draws only
 * PUBLIC data. The canvas fills the page behind the UI; `houseArea` and `eyesArea` are the
 * elements that mark where each view goes.
 */
export class TvStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(HOUSE_FOV, 1, 1, 120);
  private readonly clock = new THREE.Clock();
  private readonly hemi = new THREE.HemisphereLight(0x8a97b8, 0x2a1c12, 1.5);
  private readonly moon = new THREE.DirectionalLight(0xa9b9e6, 1.5);
  private readonly monster = new MonsterActor(this.scene);
  private readonly trail = new MonsterTrail();
  private readonly eyes = new FirstPersonView();
  private readonly covers = new Map<string, THREE.Object3D>();
  private readonly plates = new Map<string, THREE.Object3D>();
  private map: MapPayload | null = null;
  private view: MansionView | null = null;
  private mansion: Mansion | null = null;
  private avatars: Avatars | null = null;
  private lamps: Lamps | null = null;
  private props: LivingProps | null = null;
  private readonly focus = new THREE.Vector3();
  private readonly focusSize = new THREE.Vector2(8, 6);
  private framed = false;
  private frames = 0;
  /** Swapped: the monster's eyes fill the screen and the house goes to the small frame. */
  eyesBig = false;

  /** @throws if the browser has no WebGL (the caller falls back to the flat plan). */
  constructor(
    private readonly container: HTMLElement,
    private readonly houseArea: HTMLElement,
    private readonly eyesArea: HTMLElement,
    private readonly quality: Quality,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, quality.maxPixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.5;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setScissorTest(true);
    this.renderer.info.autoReset = false;
    container.append(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x0b1310);
    // The monster's own body never shows in its own view.
    this.monster.root.traverse((o) => o.layers.set(HOUSE_ONLY));
    this.trail.root.userData.shared = true;
    this.trail.root.traverse((o) => o.layers.set(HOUSE_ONLY));
    this.scene.add(this.trail.root);
    this.eyes.camera.layers.enableAll();
    this.eyes.camera.layers.disable(HOUSE_ONLY);
    this.addLights();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** Builds the house once; the plan is re-sent on reconnects and never changes. */
  async setMap(map: MapPayload): Promise<void> {
    if (this.map) return;
    if (map.zonas.length > MAX_ROOMS) throw new Error(`La TV admite hasta ${MAX_ROOMS} cuartos.`);
    this.map = map;
    this.mansion = new Mansion(this.scene, map);
    this.lamps = new Lamps(this.scene, map.decoracion, Math.max(LAMP_LIGHTS, this.quality.lampLights));
    this.props = new LivingProps(this.scene, map);
    this.avatars = new Avatars(this.scene, map.jugadorRadio, "", this.quality, {
      decorate: (_id, player) => this.playerMarker(player),
    });
    // Sprites are painted once: without the font loaded they'd stay in the fallback serif.
    await document.fonts.load("600 64px Grenze");
    for (const zone of map.zonas) this.addRoomMarks(zone);
    this.sortIntoRooms();
    if (this.view) this.setView(this.view);
    await this.mansion.loadFurniture();
    this.sortIntoRooms();
  }

  setView(view: MansionView): void {
    this.view = view;
    this.mansion?.setLockedDoors(view.lockedDoors);
    this.avatars?.sync(view.players);
    this.monster.sync(view.monster, true);
    this.map?.zonas.forEach((zone, i) => {
      const explored = view.zones[zone.id]?.explored ?? false;
      if (explored) this.camera.layers.enable(ROOM_LAYER + i);
      else this.camera.layers.disable(ROOM_LAYER + i);
      const cover = this.covers.get(zone.id);
      const plate = this.plates.get(zone.id);
      if (cover) cover.visible = !explored;
      if (plate) plate.visible = explored;
    });
  }

  /** The house reacts where it scared someone. */
  scare(zoneId: string): void {
    const rect = this.map?.zonas.find((z) => z.id === zoneId)?.rect;
    if (rect) this.props?.gust(rect.x + rect.ancho / 2, rect.z + rect.fondo / 2);
  }

  // ---------- building ----------

  private addLights(): void {
    this.moon.position.set(4, 18, 2);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.setScalar(this.quality.shadowMapSize * 2);
    this.moon.shadow.bias = -0.0005;
    this.moon.shadow.normalBias = 0.03;
    const shadowCamera = this.moon.shadow.camera;
    shadowCamera.left = shadowCamera.bottom = -16;
    shadowCamera.right = shadowCamera.top = 16;
    shadowCamera.far = 45;
    this.scene.add(this.hemi, this.moon, this.moon.target);
    this.camera.layers.enable(HOUSE_ONLY);
  }

  /** Puts everything that stands in a room on that room's layer (walls, people and marks are shared). */
  private sortIntoRooms(): void {
    const center = new THREE.Vector3();
    const box = new THREE.Box3();
    for (const object of this.scene.children) {
      if (object.userData.shared || (object as THREE.Light).isLight) continue;
      box.setFromObject(object);
      if (box.isEmpty()) continue;
      box.getCenter(center);
      const room = this.map!.zonas.findIndex(
        ({ rect: r }) => center.x >= r.x && center.x <= r.x + r.ancho && center.z >= r.z && center.z <= r.z + r.fondo,
      );
      if (room >= 0) object.traverse((o) => o.layers.set(ROOM_LAYER + room));
    }
  }

  /** Name plate for explored rooms, dark cover with "???" for the rest. */
  private addRoomMarks({ id, nombre, rect: r }: MapPayload["zonas"][number]): void {
    const plate = textSprite(nombre, { height: 0.62, color: "#1f1a16", background: "#efe6d0" });
    plate.position.set(r.x + r.ancho / 2, 1.1, r.z + 0.35);

    const cover = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(r.ancho, r.fondo), new THREE.MeshBasicMaterial({ color: 0x101c17 }));
    floor.rotation.x = -Math.PI / 2;
    const unknown = textSprite("???", { height: 1, color: "#7d9186" });
    unknown.position.y = 0.5;
    cover.add(floor, unknown);
    cover.position.set(r.x + r.ancho / 2, 0.02, r.z + r.fondo / 2);

    for (const mark of [plate, cover]) {
      mark.userData.shared = true;
      mark.traverse((o) => o.layers.set(HOUSE_ONLY));
      this.scene.add(mark);
    }
    this.plates.set(id, plate);
    this.covers.set(id, cover);
  }

  private playerMarker(player: PlayerView): THREE.Object3D {
    const color = characterColor(player);
    const marker = new THREE.Group();
    // Name only: with the trade, tags of people standing together covered each other. The side list has both.
    const tag = textSprite(player.name, { height: 0.6, color });
    tag.position.y = 2.2;
    marker.add(tag, floorGlow(color));
    marker.traverse((o) => o.layers.set(HOUSE_ONLY));
    return marker;
  }

  // ---------- each frame ----------

  private frame(): void {
    // Clamp dt: a backgrounded tab returns with a huge delta.
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const time = this.clock.elapsedTime;
    this.avatars?.update(dt, time);
    this.monster.update(dt, time);
    this.trail.update(this.monster.root, this.view?.monster.active ?? false);
    this.mansion?.updateDoors(dt);
    this.props?.update(dt, time);
    this.lamps?.update(dt, time, this.focus);
    this.updateFocus(dt);
    this.renderer.info.reset();

    const page: Box = { x: 0, y: 0, width: this.container.clientWidth, height: this.container.clientHeight };
    if (page.width === 0 || page.height === 0) return;
    const inset = this.view?.monster.active ? boxOf(this.eyesArea) : null;
    if (!inset) return this.drawHouse(page, boxOf(this.houseArea) ?? page);
    if (this.eyesBig) {
      this.drawEyes(page);
      this.drawHouse(inset, inset);
    } else {
      this.drawHouse(page, boxOf(this.houseArea) ?? page);
      this.drawEyes(inset);
    }
  }

  /** @param usable part of `viewport` not covered by panels: the house is centered there. */
  private drawHouse(viewport: Box, usable: Box): void {
    const tan = Math.tan(THREE.MathUtils.degToRad(HOUSE_FOV / 2));
    const depth = this.focusSize.y * CAMERA_DIRECTION.y + DOLLHOUSE_WALL;
    const distance = Math.max(
      (depth * viewport.height) / (2 * tan * usable.height),
      (this.focusSize.x * viewport.height) / (2 * tan * usable.width),
    );
    this.camera.aspect = viewport.width / viewport.height;
    this.camera.position.copy(this.focus).addScaledVector(CAMERA_DIRECTION, distance);
    this.camera.lookAt(this.focus);
    const shiftX = viewport.x + viewport.width / 2 - (usable.x + usable.width / 2);
    const shiftY = viewport.y + viewport.height / 2 - (usable.y + usable.height / 2);
    // Also updates the projection matrix.
    this.camera.setViewOffset(viewport.width, viewport.height, shiftX, shiftY, viewport.width, viewport.height);

    this.mansion?.setWallHeight(DOLLHOUSE_WALL);
    if (this.frames++ % SHADOW_EVERY === 0) this.renderer.shadowMap.needsUpdate = true;
    this.draw(this.camera, viewport);
  }

  private drawEyes(viewport: Box): void {
    this.mansion?.setWallHeight(WALL_HEIGHT);
    this.eyes.setAspect(viewport.width / viewport.height);
    this.eyes.follow(this.monster.root, this.monster.distanceWalked);
    const restore = this.eyes.applySight({ scene: this.scene, hemi: this.hemi, moon: this.moon });
    this.draw(this.eyes.camera, viewport);
    restore();
  }

  private draw(camera: THREE.Camera, v: Box): void {
    // WebGL counts Y from the bottom, the page from the top.
    const y = this.container.clientHeight - v.y - v.height;
    this.renderer.setViewport(v.x, y, v.width, v.height);
    this.renderer.setScissor(v.x, y, v.width, v.height);
    this.renderer.render(this.scene, camera);
  }

  /** Frames the rooms that matter (explored + where the monster is), so early on the house looks close. */
  private updateFocus(dt: number): void {
    const { map, view } = this;
    if (!map || !view) return;
    const rooms = map.zonas
      .filter((z) => view.zones[z.id]?.explored || (view.monster.active && view.monster.zone === z.id))
      .map((z) => z.rect);
    if (rooms.length === 0) return;
    const left = Math.min(...rooms.map((r) => r.x)) - FRAME_MARGIN;
    const right = Math.max(...rooms.map((r) => r.x + r.ancho)) + FRAME_MARGIN;
    const top = Math.min(...rooms.map((r) => r.z)) - FRAME_MARGIN;
    const bottom = Math.max(...rooms.map((r) => r.z + r.fondo)) + FRAME_MARGIN;
    const blend = this.framed ? 1 - Math.exp(-FRAME_RATE * dt) : 1;
    this.framed = true;
    this.focus.lerp(new THREE.Vector3((left + right) / 2, 0, (top + bottom) / 2), blend);
    this.focusSize.lerp(new THREE.Vector2(right - left, bottom - top), blend);
    this.moon.target.position.copy(this.focus);
    this.moon.position.set(this.focus.x + 4, 18, this.focus.z + 2);
  }

  private resize(): void {
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
  }
}

/** Where an element is on the page, or null if it's hidden. */
function boxOf(element: HTMLElement): Box | null {
  const r = element.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
}
