import type { Scenario } from "./scenario.ts";

/**
 * Server-only state: never synced. Holds what is still hidden in each zone
 * and each player's private inventory.
 */
export class HiddenState {
  private readonly lootByZone = new Map<string, string[]>();
  private readonly inventories = new Map<string, string[]>();

  constructor(scenario: Scenario) {
    // Copy arrays: taking loot must not mutate the shared scenario data.
    for (const zone of scenario.zonas) this.lootByZone.set(zone.id, [...zone.objetos]);
  }

  addPlayer(sessionId: string): void {
    this.inventories.set(sessionId, []);
  }

  removePlayer(sessionId: string): void {
    this.inventories.delete(sessionId);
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
