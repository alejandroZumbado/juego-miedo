import type { Scenario } from "./scenario.ts";

/**
 * Server-only state: never synced. Holds what is still hidden in each zone
 * and each player's private inventory.
 */
export class HiddenState {
  /** Furniture id → items still inside. */
  private readonly lootByFurniture = new Map<string, string[]>();
  private readonly inventories = new Map<string, string[]>();

  constructor(scenario: Scenario) {
    // Copy arrays: taking loot must not mutate the shared scenario data.
    for (const zone of scenario.zonas) {
      for (const f of zone.muebles) this.lootByFurniture.set(f.id, [...(f.objetos ?? [])]);
    }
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
   * Moves the next item of that furniture into the player's inventory. One item per search
   * (not all at once) so a piece with two items can be shared between players.
   * @returns the item name, or null if the piece is empty or unknown.
   */
  searchFurniture(sessionId: string, furnitureId: string): string | null {
    const loot = this.lootByFurniture.get(furnitureId);
    const inventory = this.inventories.get(sessionId);
    if (!loot || !inventory || loot.length === 0) return null;
    const item = loot.shift()!;
    inventory.push(item);
    return item;
  }
}
