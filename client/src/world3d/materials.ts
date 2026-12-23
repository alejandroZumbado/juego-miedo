import * as THREE from "three";

// Assets still live under /proto/ (where the approved prototype put them); moving them is cosmetic.
// BASE_URL, not "/": the itch.io build is served from a sub-folder (vite.config.ts, mode "itch").
export const TEXTURES_URL = `${import.meta.env.BASE_URL}proto/textures/`;
export const MODELS_URL = `${import.meta.env.BASE_URL}proto/models/`;

/**
 * Loads one Poly Haven PBR set, named `<id>_diff|nor_gl|arm_1k.jpg` (renamed to this one
 * convention when copied in, since Poly Haven itself mixes "diff" and "Diffuse").
 * ARM = AO (R) + roughness (G) + metalness (B) packed in one image, so the same texture
 * feeds the three maps (one download instead of three).
 * @param repeat tiles per UV unit; pass [1, 1] when the geometry's UVs are already in meters/tile.
 */
export function pbrMaterial(
  loader: THREE.TextureLoader,
  name: string,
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
    map: load(`${name}_diff_1k.jpg`, true),
    normalMap: load(`${name}_nor_gl_1k.jpg`, false),
    aoMap: arm,
    roughnessMap: arm,
    metalnessMap: arm,
  });
}

/**
 * Per-texture fixes. dirty_carpet's color map is very dark (avg ~50/255) and its baked AO
 * averages ~0.5, so under our dim lights rugs rendered pure black.
 * `brighten` multiplies the albedo (linear, may exceed 1); `ao` overrides aoMapIntensity.
 */
const TUNING: Record<string, { brighten?: number; ao?: number }> = {
  dirty_carpet: { brighten: 2.2, ao: 0.35 },
};

/** One material per texture id, shared by every surface that uses it (fewer GPU uploads). */
export class MaterialCache {
  private readonly byName = new Map<string, THREE.MeshStandardMaterial>();
  private readonly loader = new THREE.TextureLoader();

  get(name: string): THREE.MeshStandardMaterial {
    let mat = this.byName.get(name);
    if (!mat) {
      // [1, 1]: tiling comes from the UVs (scaled per piece), so ONE material serves every size.
      mat = pbrMaterial(this.loader, name, [1, 1]);
      const tune = TUNING[name];
      if (tune?.brighten) mat.color.setScalar(tune.brighten);
      if (tune?.ao !== undefined) mat.aoMapIntensity = tune.ao;
      this.byName.set(name, mat);
    }
    return mat;
  }
}
