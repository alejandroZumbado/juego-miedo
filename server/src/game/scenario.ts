import mansionPrueba from "../data/mansion-prueba.json" with { type: "json" };

/** A room of the house as defined in the scenario JSON. */
export interface ZoneDef {
  id: string;
  nombre: string;
  vecinas: string[];
  objetos: string[];
}

/** Data-driven scenario: stories live in JSON so new ones need no code changes. */
export interface Scenario {
  id: string;
  nombre: string;
  inicio: string;
  zonas: ZoneDef[];
}

/**
 * Loads a scenario and checks its references, so a typo in the JSON fails
 * at room creation instead of mid-game.
 * @throws Error if `inicio` or any `vecinas` entry points to an unknown zone.
 */
export function loadScenario(): Scenario {
  const scenario = mansionPrueba as Scenario;
  const ids = new Set(scenario.zonas.map((z) => z.id));
  if (!ids.has(scenario.inicio)) {
    throw new Error(`Escenario ${scenario.id}: zona de inicio desconocida "${scenario.inicio}"`);
  }
  for (const zone of scenario.zonas) {
    for (const next of zone.vecinas) {
      if (!ids.has(next)) throw new Error(`Escenario ${scenario.id}: "${zone.id}" apunta a zona desconocida "${next}"`);
    }
  }
  return scenario;
}
