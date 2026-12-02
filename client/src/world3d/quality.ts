/** Render settings per quality tier. "baja" approximates an Android 7-era phone budget. */
export interface Quality {
  name: "alta" | "baja";
  /** Cap on devicePixelRatio: the single biggest GPU cost on phones with dense screens. */
  maxPixelRatio: number;
  shadowMapSize: number;
  antialias: boolean;
  /** Real PointLights on the lamps nearest the player (each one costs on every lit pixel). */
  lampLights: number;
}

const TIERS: Record<Quality["name"], Quality> = {
  alta: { name: "alta", maxPixelRatio: 2, shadowMapSize: 1024, antialias: true, lampLights: 4 },
  baja: { name: "baja", maxPixelRatio: 1, shadowMapSize: 512, antialias: false, lampLights: 2 },
};

/** Reads ?calidad=baja|alta; defaults to "baja" on touch devices since players use phones. */
export function pickQuality(search: string, isTouch: boolean): Quality {
  const asked = new URLSearchParams(search).get("calidad");
  if (asked === "alta" || asked === "baja") return TIERS[asked];
  return isTouch ? TIERS.baja : TIERS.alta;
}
