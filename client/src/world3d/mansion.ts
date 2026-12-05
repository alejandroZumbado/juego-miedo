import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MODELS_URL, MaterialCache } from "./materials.ts";
import type { MapPayload, RectView } from "../shared/types.ts";

export const WALL_HEIGHT = 2.8;
// Walls south of the player drop to this height so they never hide the player from the
// top-down camera (standard "cutaway" for interiors seen from above).
const CUTAWAY_HEIGHT = 0.4;
// Per-second blend toward the target height: fast enough to feel instant, slow enough not to pop.
const CUTAWAY_SPEED = 8;
// Meters of wood/wallpaper per texture tile (matches the approved prototype look).
const FLOOR_TILE = 2;
const WALL_TILE = 2.5;
// House defaults when a room doesn't pick its own floor/wall texture.
const DEFAULT_FLOOR = "wood_floor_worn";
const DEFAULT_WALL = "decrepit_wallpaper";
// Rugs float this much above the floor so they never z-fight with it.
const RUG_LIFT = 0.005;
const DOOR_TEXTURE = "weathered_brown_planks";
const DOOR_THICKNESS = 0.08;
const DOOR_OPEN_ANGLE = Math.PI / 2;
// Slow on purpose: an old, heavy door (radians per second).
const DOOR_SPEED = 1.1;
// How far past a wall face we probe to find which room that face looks into.
const FACE_PROBE = 0.2;

interface WallPiece {
  mesh: THREE.Mesh;
  /** Runs along X (east-west): the only kind that can stand between camera and player. */
  horizontal: boolean;
  centerZ: number;
}

/**
 * The whole house in 3D, built from the server's floor plan (message "mapa"), so what
 * the phone draws is exactly what the server collides against.
 */
export class Mansion {
  private readonly walls: WallPiece[] = [];

  /** Doors with a lock, by id. The rest of the doorways are just openings. */
  private readonly doors = new Map<string, { mesh: THREE.Mesh; open: boolean }>();

  private readonly materials = new MaterialCache();

  constructor(private readonly scene: THREE.Scene, private readonly map: MapPayload) {
    for (const zone of map.zonas) this.addFloor(zone.rect, this.materials.get(zone.piso ?? DEFAULT_FLOOR));
    for (const rug of map.alfombras) this.addRug(rug.rect, this.materials.get(rug.textura));
    for (const rect of map.paredes) this.addWall(rect);
    for (const door of map.puertas) if (door.hoja) this.addDoor(door.id, door.hoja);
    this.addCeiling();
  }

  /**
   * Loads furniture + decor (each GLB once, cloned per use: clones share GPU buffers).
   * @throws if a model fails to load, so the caller can show the error instead of a half-furnished house.
   */
  async loadFurniture(): Promise<void> {
    const gltf = new GLTFLoader();
    const files = [...new Set([...this.map.muebles, ...this.map.decoracion].map((f) => f.archivo))];
    const models = new Map(
      await Promise.all(files.map(async (file) => [file, (await gltf.loadAsync(MODELS_URL + file)).scene] as const)),
    );
    // Only floor-standing pieces cast shadows: the flashlight re-renders every caster into its
    // shadow map, and cups/books/frames add draw calls without a visible shadow from above.
    for (const f of this.map.muebles) this.place(models.get(f.archivo)!, f.x, 0, f.z, f.giro, true);
    for (const d of this.map.decoracion) this.place(models.get(d.archivo)!, d.x, d.y, d.z, d.giro, d.y === 0);
  }

  private place(source: THREE.Object3D, x: number, y: number, z: number, giro: number, castShadow: boolean): void {
    const model = source.clone();
    // Models are real-scale, origin at bottom center, facing +Z; giro 90 = facing +X (east).
    model.position.set(x, y, z);
    model.rotation.y = THREE.MathUtils.degToRad(giro);
    model.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      o.castShadow = castShadow;
      o.receiveShadow = true;
    });
    // Static scenery: compute the world matrix once instead of every frame.
    model.updateMatrixWorld(true);
    model.matrixAutoUpdate = false;
    model.traverse((o) => (o.matrixAutoUpdate = false));
    this.scene.add(model);
  }

  /** Lowers horizontal walls south of the viewer and restores the rest. Call every frame. */
  updateCutaway(viewerZ: number, dt: number): void {
    const blend = Math.min(1, CUTAWAY_SPEED * dt);
    for (const wall of this.walls) {
      const target = wall.horizontal && wall.centerZ > viewerZ ? CUTAWAY_HEIGHT : WALL_HEIGHT;
      const height = THREE.MathUtils.lerp(wall.mesh.scale.y * WALL_HEIGHT, target, blend);
      wall.mesh.scale.y = height / WALL_HEIGHT;
      wall.mesh.position.y = height / 2;
    }
  }

  /** Tells which doors are still locked; the others swing open in `updateDoors`. */
  setLockedDoors(locked: readonly string[]): void {
    for (const [id, door] of this.doors) door.open = !locked.includes(id);
  }

  /** Call every frame. */
  updateDoors(dt: number): void {
    for (const { mesh, open } of this.doors.values()) {
      // Also closes: a rematch locks the doors again.
      const step = (open ? DOOR_SPEED : -DOOR_SPEED) * dt;
      mesh.rotation.y = Math.min(DOOR_OPEN_ANGLE, Math.max(0, mesh.rotation.y + step));
    }
  }

  /** Same height for every wall: full for first-person views, low for the TV's dollhouse view. */
  setWallHeight(height: number): void {
    for (const { mesh } of this.walls) {
      mesh.scale.y = height / WALL_HEIGHT;
      mesh.position.y = height / 2;
    }
  }

  /** Faces down only: first-person views get a ceiling, cameras above the house see through it. */
  private addCeiling(): void {
    const material = new THREE.MeshStandardMaterial({ color: 0x2a2019, roughness: 1 });
    for (const { rect: r } of this.map.zonas) {
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(r.ancho, r.fondo), material);
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(r.x + r.ancho / 2, WALL_HEIGHT, r.z + r.fondo / 2);
      this.scene.add(ceiling);
    }
  }

  private addFloor(r: RectView, material: THREE.Material): void {
    const geometry = new THREE.PlaneGeometry(r.ancho, r.fondo);
    scaleUVs(geometry, r.ancho / FLOOR_TILE, r.fondo / FLOOR_TILE);
    const floor = new THREE.Mesh(geometry, material);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(r.x + r.ancho / 2, 0, r.z + r.fondo / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private addRug(r: RectView, material: THREE.Material): void {
    const geometry = new THREE.PlaneGeometry(r.ancho, r.fondo);
    // Rugs show the texture once (not tiled): a woven pattern repeating looks like flooring.
    const rug = new THREE.Mesh(geometry, material);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(r.x + r.ancho / 2, RUG_LIFT, r.z + r.fondo / 2);
    rug.receiveShadow = true;
    this.scene.add(rug);
  }

  private addWall(r: RectView): void {
    const geometry = new THREE.BoxGeometry(r.ancho, WALL_HEIGHT, r.fondo);
    // Good enough: long faces tile correctly; the thin ends and the top get stretched, unnoticeable.
    scaleUVs(geometry, Math.max(r.ancho, r.fondo) / WALL_TILE, WALL_HEIGHT / WALL_TILE);
    const mesh = new THREE.Mesh(geometry, this.wallFaceMaterials(r));
    mesh.position.set(r.x + r.ancho / 2, WALL_HEIGHT / 2, r.z + r.fondo / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    // Walls belong to two rooms: the TV must not hide them with either (tv/stage.ts).
    mesh.userData.shared = true;
    this.scene.add(mesh);
    this.walls.push({ mesh, horizontal: r.ancho > r.fondo, centerZ: r.z + r.fondo / 2 });
  }

  /** Fills the doorway up to the ceiling (walls have no lintel) and turns around one of its ends. */
  private addDoor(id: string, r: RectView): void {
    const horizontal = r.ancho > r.fondo;
    const geometry = new THREE.BoxGeometry(horizontal ? r.ancho : DOOR_THICKNESS, WALL_HEIGHT, horizontal ? DOOR_THICKNESS : r.fondo);
    geometry.translate(horizontal ? r.ancho / 2 : 0, 0, horizontal ? 0 : r.fondo / 2);
    const mesh = new THREE.Mesh(geometry, this.materials.get(DOOR_TEXTURE));
    mesh.position.set(horizontal ? r.x : r.x + r.ancho / 2, WALL_HEIGHT / 2, horizontal ? r.z + r.fondo / 2 : r.z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.shared = true;
    this.scene.add(mesh);
    this.doors.set(id, { mesh, open: false });
    // Cut away and lowered like the wall it stands in.
    this.walls.push({ mesh, horizontal, centerZ: r.z + r.fondo / 2 });
  }

  /**
   * Box faces in three.js order (+x, -x, +y, -y, +z, -z). Each side face gets the wall texture
   * of the room it faces, so a wall shared by kitchen and dining room shows tiles on one
   * side and wallpaper on the other without splitting the collision box.
   */
  private wallFaceMaterials(r: RectView): THREE.Material[] {
    const cx = r.x + r.ancho / 2;
    const cz = r.z + r.fondo / 2;
    const faceTexture = (x: number, z: number) => this.zoneAt(x, z)?.pared ?? DEFAULT_WALL;
    const px = this.materials.get(faceTexture(r.x + r.ancho + FACE_PROBE, cz));
    const nx = this.materials.get(faceTexture(r.x - FACE_PROBE, cz));
    const pz = this.materials.get(faceTexture(cx, r.z + r.fondo + FACE_PROBE));
    const nz = this.materials.get(faceTexture(cx, r.z - FACE_PROBE));
    const top = this.materials.get(DEFAULT_WALL);
    return [px, nx, top, top, pz, nz];
  }

  private zoneAt(x: number, z: number): MapPayload["zonas"][number] | undefined {
    return this.map.zonas.find(({ rect: q }) => x >= q.x && x <= q.x + q.ancho && z >= q.z && z <= q.z + q.fondo);
  }
}

function scaleUVs(geometry: THREE.BufferGeometry, u: number, v: number): void {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
}
