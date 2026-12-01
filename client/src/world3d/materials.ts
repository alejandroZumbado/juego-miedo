import * as THREE from "three";

// Assets still live under /proto/ (where the approved prototype put them); moving them is cosmetic.
export const TEXTURES_URL = "/proto/textures/";
export const MODELS_URL = "/proto/models/";

/**
 * Loads one Poly Haven PBR set. ARM = AO (R) + roughness (G) + metalness (B) packed in one
 * image, so the same texture feeds the three maps (one download instead of three).
 * @param repeat tiles per UV unit; pass [1, 1] when the geometry's UVs are already in meters/tile.
 */
export function pbrMaterial(
  loader: THREE.TextureLoader,
  name: string,
  diffuseSuffix: string,
  repeat: [number, number],
): THREE.MeshStandardMaterial {
  const load = (file: string, color: boolean) => {
    const t = loader.load(TEXTURES_URL + file);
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
