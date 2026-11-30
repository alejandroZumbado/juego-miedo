import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Room size in meters (1 unit = 1 m). Small on purpose: one room = what a phone renders. */
export const ROOM = { width: 8, depth: 6, wallHeight: 2.8, wallThickness: 0.2 };

const TEX = "/proto/textures/";
const MODELS = "/proto/models/";

/** Furniture layout. Poly Haven models are real-scale with origin at bottom center (convert.py). */
const FURNITURE: { file: string; x: number; z: number; rotY: number }[] = [
  { file: "GothicCabinet_01.glb", x: -2.2, z: -ROOM.depth / 2 + 0.7, rotY: 0 },
  { file: "GothicCommode_01.glb", x: ROOM.width / 2 - 0.4, z: 0.6, rotY: -Math.PI / 2 },
  { file: "Sofa_01.glb", x: 1.2, z: 1.9, rotY: Math.PI },
  { file: "wooden_table_02.glb", x: 1.2, z: 0.4, rotY: 0 },
];

/**
 * Loads one Poly Haven PBR set. ARM = AO (R) + roughness (G) + metalness (B) packed in one
 * image, so the same texture feeds the three maps (one download instead of three).
 */
function pbrMaterial(loader: THREE.TextureLoader, name: string, diffuseSuffix: string, repeat: [number, number]) {
  const load = (file: string, color: boolean) => {
    const t = loader.load(TEX + file);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    // Only the color map is sRGB; data maps must stay linear or lighting goes wrong.
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const arm = load(`${name}_arm_1k.jpg`, false);
  return new THREE.MeshStandardMaterial({
    map: load(`${name}_${diffuseSuffix}_1k.jpg`, true),
    normalMap: load(`${name}_nor_gl_1k.jpg`, false),
    aoMap: arm,
    roughnessMap: arm,
    metalnessMap: arm,
  });
}

function buildShell(scene: THREE.Scene, loader: THREE.TextureLoader): void {
  const { width, depth, wallHeight: h, wallThickness: t } = ROOM;
  // Floor texture covers ~2 m per tile: matches real plank width at this camera distance.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    pbrMaterial(loader, "wood_floor_worn", "Diffuse", [width / 2, depth / 2]),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wallMat = pbrMaterial(loader, "decrepit_wallpaper", "Diffuse", [width / 2.5, h / 2.5]);
  // The wall nearest the camera (+Z) is a low "cutaway" so it never hides the player:
  // standard trick for top-down views of interiors.
  const CUTAWAY = 0.4;
  const walls: [number, number, number, number, number][] = [
    [width + 2 * t, t, 0, -depth / 2 - t / 2, h],
    [width + 2 * t, t, 0, depth / 2 + t / 2, CUTAWAY],
    [t, depth, -width / 2 - t / 2, 0, h],
    [t, depth, width / 2 + t / 2, 0, h],
  ];
  for (const [w, d, x, z, wallH] of walls) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
    wall.position.set(x, wallH / 2, z);
    wall.castShadow = wall.receiveShadow = true;
    scene.add(wall);
  }
}

/**
 * Builds the room and loads furniture. Resolves with the furniture footprints (for collisions).
 * @throws if any model fails to load, so the page can show the error instead of a half room.
 */
export async function buildRoom(scene: THREE.Scene): Promise<THREE.Box3[]> {
  buildShell(scene, new THREE.TextureLoader());
  const gltf = new GLTFLoader();
  const loaded = await Promise.all(
    FURNITURE.map(async (f) => {
      const model = (await gltf.loadAsync(MODELS + f.file)).scene;
      model.position.set(f.x, 0, f.z);
      model.rotation.y = f.rotY;
      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
      });
      scene.add(model);
      return new THREE.Box3().setFromObject(model);
    }),
  );
  return loaded;
}
