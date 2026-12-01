import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MODELS_URL, pbrMaterial } from "./materials.ts";
import type { MapPayload, RectView } from "../shared/types.ts";

const WALL_HEIGHT = 2.8;
// Walls south of the player drop to this height so they never hide the player from the
// top-down camera (standard "cutaway" for interiors seen from above).
const CUTAWAY_HEIGHT = 0.4;
// Per-second blend toward the target height: fast enough to feel instant, slow enough not to pop.
const CUTAWAY_SPEED = 8;
// Meters of wood/wallpaper per texture tile (matches the approved prototype look).
const FLOOR_TILE = 2;
const WALL_TILE = 2.5;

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

  constructor(private readonly scene: THREE.Scene, private readonly map: MapPayload) {
    const loader = new THREE.TextureLoader();
    // [1, 1]: tiling comes from the UVs (scaled per piece), so ONE material serves every size.
    const floorMat = pbrMaterial(loader, "wood_floor_worn", "Diffuse", [1, 1]);
    const wallMat = pbrMaterial(loader, "decrepit_wallpaper", "Diffuse", [1, 1]);
    for (const zone of map.zonas) this.addFloor(zone.rect, floorMat);
    for (const rect of map.paredes) this.addWall(rect, wallMat);
  }

  /**
   * Loads every furniture model (each GLB once, cloned per use: clones share GPU buffers).
   * @throws if a model fails to load, so the caller can show the error instead of a half-furnished house.
   */
  async loadFurniture(): Promise<void> {
    const gltf = new GLTFLoader();
    const files = [...new Set(this.map.muebles.map((f) => f.archivo))];
    const models = new Map(
      await Promise.all(files.map(async (file) => [file, (await gltf.loadAsync(MODELS_URL + file)).scene] as const)),
    );
    for (const f of this.map.muebles) {
      const model = models.get(f.archivo)!.clone();
      // Models are real-scale, origin at bottom center, facing +Z; giro 90 = facing +X (east).
      model.position.set(f.x, 0, f.z);
      model.rotation.y = THREE.MathUtils.degToRad(f.giro);
      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
      });
      this.scene.add(model);
    }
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

  private addFloor(r: RectView, material: THREE.Material): void {
    const geometry = new THREE.PlaneGeometry(r.ancho, r.fondo);
    scaleUVs(geometry, r.ancho / FLOOR_TILE, r.fondo / FLOOR_TILE);
    const floor = new THREE.Mesh(geometry, material);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(r.x + r.ancho / 2, 0, r.z + r.fondo / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private addWall(r: RectView, material: THREE.Material): void {
    const geometry = new THREE.BoxGeometry(r.ancho, WALL_HEIGHT, r.fondo);
    // Good enough: long faces tile correctly; the thin ends and the top get stretched, unnoticeable.
    scaleUVs(geometry, Math.max(r.ancho, r.fondo) / WALL_TILE, WALL_HEIGHT / WALL_TILE);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(r.x + r.ancho / 2, WALL_HEIGHT / 2, r.z + r.fondo / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.walls.push({ mesh, horizontal: r.ancho > r.fondo, centerZ: r.z + r.fondo / 2 });
  }
}

function scaleUVs(geometry: THREE.BufferGeometry, u: number, v: number): void {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
}
