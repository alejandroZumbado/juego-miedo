import type { Scenario } from "./scenario.ts";
import type { PlannedAction } from "./actions.ts";

/**
 * Server-only state: never synced. Holds what is still hidden in each zone,
 * each player's private inventory and their secret plan for the round.
 */
export class HiddenState {
  private readonly lootByZone = new Map<string, string[]>();
  private readonly inventories = new Map<string, string[]>();
  // This round's secret plans; only revealed through their effects at resolution.
  private readonly choices = new Map<string, PlannedAction>();

  constructor(scenario: Scenario) {
    // Copy arrays: taking loot must not mutate the shared scenario data.
    for (const zone of scenario.zonas) this.lootByZone.set(zone.id, [...zone.objetos]);
  }

  addPlayer(sessionId: string): void {
    this.inventories.set(sessionId, []);
  }

  removePlayer(sessionId: string): void {
    this.inventories.delete(sessionId);
    this.choices.delete(sessionId);
  }

  /** Overwrites any earlier choice: players may change their mind until the timer ends. */
  setChoice(sessionId: string, action: PlannedAction): void {
    this.choices.set(sessionId, action);
  }

  choiceOf(sessionId: string): PlannedAction | undefined {
    return this.choices.get(sessionId);
  }

  /** Returns the choice (default "esperar") and forgets it for the next round. */
  takeChoice(sessionId: string): PlannedAction {
    const action = this.choices.get(sessionId) ?? { tipo: "esperar" };
    this.choices.delete(sessionId);
    return action;
  }

  inventoryOf(sessionId: string): readonly string[] {
    return this.inventories.get(sessionId) ?? [];
  }

  /**
   * Takes a random remaining item from the zone into the player's inventory.
   * @returns the item name, or null if the zone is empty.
   */
  searchZone(sessionId: string, zoneId: string): string | null {
    const loot = this.lootByZone.get(zoneId);
    const inventory = this.inventories.get(sessionId);
    if (!loot || !inventory || loot.length === 0) return null;
    const [item] = loot.splice(Math.floor(Math.random() * loot.length), 1);
    inventory.push(item);
    return item;
  }
}
