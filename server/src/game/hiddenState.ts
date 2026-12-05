import type { Scenario } from "./scenario.ts";

/**
 * Server-only state: never synced. Holds what is still hidden in each zone
 * and each player's private inventory.
 */
export class HiddenState {
  /** Furniture id → items still inside. */
  private readonly lootByFurniture = new Map<string, string[]>();
  private readonly inventories = new Map<string, string[]>();
  /** Item → furniture it was hidden in, to put it back if its owner leaves. */
  private readonly homeOf = new Map<string, string>();

  constructor(scenario: Scenario) {
    // Copy arrays: taking loot must not mutate the shared scenario data.
    for (const zone of scenario.zonas) {
      for (const f of zone.muebles) {
        this.lootByFurniture.set(f.id, [...(f.objetos ?? [])]);
        for (const item of f.objetos ?? []) this.homeOf.set(item, f.id);
      }
    }
  }

  addPlayer(sessionId: string): void {
    this.inventories.set(sessionId, []);
  }

  /** Their items go back where they were: losing a story item for good would make the story unfinishable. */
  removePlayer(sessionId: string): void {
    for (const item of this.inventoryOf(sessionId)) this.lootByFurniture.get(this.homeOf.get(item) ?? "")?.push(item);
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

  /** @returns false (and nothing moves) if the giver doesn't have it or the receiver isn't playing. */
  giveItem(from: string, to: string, item: string): boolean {
    const source = this.inventories.get(from);
    const target = this.inventories.get(to);
    const index = source?.indexOf(item) ?? -1;
    if (!source || !target || index < 0) return false;
    source.splice(index, 1);
    target.push(item);
    return true;
  }
}
