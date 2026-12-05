import type { MonsterState } from "../state.ts";
import { WALK_SPEED, isBlocked, stepPosition, type MoveIntent } from "./movement.ts";
import { NavGrid, type Point } from "./navGrid.ts";
import { zoneAt, type Scenario, type ZoneDef } from "./scenario.ts";
import type { Rect } from "./scenarioGeometry.ts";

/** "ia" walks by itself; "traidor" is steered from a player's phone; "fuera" = not in the house. */
export const MONSTER_ORDERS = ["ia", "traidor", "fuera"] as const;
export type MonsterOrder = (typeof MONSTER_ORDERS)[number];

// All below the players' 2.2 m/s: someone who notices it in time can always get away.
const PATROL_SPEED = 1.1;
const CHASE_SPEED = 1.8;
const TRAITOR_SPEED = 2;
const REACH = 0.9;
// After reaching someone it loses interest for a while, so nobody gets locked in a corner.
const REST_SECONDS = 12;
const REPATH_SECONDS = 0.5;
const WAYPOINT_REACHED = 0.15;
const LOOK_DIRECTIONS = 16;
const LOOK_MAX = 12; // meters

/** Who the monster can notice. Callers leave out offline players and whoever is steering it. */
export interface Prey extends Point {
  id: string;
  zone: string;
}

/** What happened this tick. The room decides the consequences (narration, scares, sanity later). */
export interface MonsterEvents {
  enteredZone?: string;
  reached?: Prey;
}

/**
 * The monster, reusable by any story: `appear`, `steer`, `release`, `leave`. Simulated on the
 * server like players. WHO steers it stays here, never in the synced state: it would unmask the traitor.
 */
export class Monster {
  private nav!: NavGrid;
  private controllerId: string | null = null;
  private intent: MoveIntent = { dx: 0, dz: 0 };
  private path: Point[] = [];
  private sincePath = 0;
  private rest = 0;

  /** @param rng injectable for tests; returns [0, 1). */
  constructor(
    private readonly state: MonsterState,
    private readonly scenario: Scenario,
    private readonly colliders: Rect[],
    private readonly rng: () => number = Math.random,
  ) {
    this.houseChanged();
  }

  /** Call after changing the colliders (a door opened): its walkable grid is precomputed. */
  houseChanged(): void {
    this.nav = new NavGrid(this.scenario.zonas.map((z) => z.rect), this.colliders);
  }

  /** Session steering it right now, or null (AI or not in the house). SECRET. */
  get controller(): string | null {
    return this.controllerId;
  }

  /**
   * Enters the house in the room farthest from everyone. Already inside = only changes who steers it.
   * @throws if that room has no free floor at all (broken scenario).
   */
  appear(controllerId: string | null, players: readonly Point[]): void {
    this.controllerId = controllerId;
    this.intent = { dx: 0, dz: 0 };
    this.path = [];
    if (this.state.active) return;
    const distance = (z: ZoneDef) => Math.min(...players.map((p) => Math.hypot(centerOf(z).x - p.x, centerOf(z).z - p.z)));
    // Never behind a locked door: it would be trapped there, unable to reach anyone.
    const reachable = (z: ZoneDef) => players.some((p) => this.nav.findPath(p, centerOf(z)).length > 0);
    const rooms = [...this.scenario.zonas].sort((a, b) => distance(b) - distance(a));
    const room = rooms.find(reachable) ?? rooms[0];
    const spot = this.nav.nearestPoint(centerOf(room));
    if (!spot) throw new Error(`El monstruo no cabe en "${room.id}".`);
    this.state.x = spot.x;
    this.state.z = spot.z;
    this.state.facing = this.openDirection(spot);
    this.state.zone = room.id;
    this.state.active = true;
    this.rest = 0;
  }

  leave(): void {
    this.state.active = false;
    this.controllerId = null;
  }

  /** The AI takes over (traitor let go or lost connection): the monster never freezes. */
  release(): void {
    this.controllerId = null;
    this.path = [];
  }

  /** Steering from the traitor's phone (already validated by parseMove). */
  steer(intent: MoveIntent, facing?: number): void {
    this.intent = intent;
    if (facing !== undefined) this.state.facing = facing;
  }

  tick(dt: number, prey: readonly Prey[]): MonsterEvents {
    if (!this.state.active) return {};
    this.rest = Math.max(0, this.rest - dt);
    if (this.controllerId) this.walk(this.intent, TRAITOR_SPEED, dt);
    else this.think(dt, prey);
    return { enteredZone: this.updateZone(), reached: this.checkReach(prey) };
  }

  private think(dt: number, prey: readonly Prey[]): void {
    // Only notices people in its own room: closing distance through walls would feel like cheating.
    const target = this.rest > 0 ? undefined : nearest(this.state, this.inMyRoom(prey));
    this.sincePath += dt;
    if (target && this.sincePath >= REPATH_SECONDS) this.goTo(target);
    else if (this.path.length === 0) this.goTo(centerOf(this.randomRoom()));
    this.followPath(target ? CHASE_SPEED : PATROL_SPEED, dt);
  }

  private goTo(p: Point): void {
    this.sincePath = 0;
    this.path = this.nav.findPath(this.state, p);
  }

  private followPath(speed: number, dt: number): void {
    const next = this.path[0];
    if (!next) return;
    const dx = next.x - this.state.x;
    const dz = next.z - this.state.z;
    const distance = Math.hypot(dx, dz);
    if (distance < WAYPOINT_REACHED) {
      this.path.shift();
      return;
    }
    this.state.facing = Math.atan2(dx, dz);
    // Grazing a corner can block both axes: drop the path and plan again from here.
    if (!this.walk({ dx: dx / distance, dz: dz / distance }, speed, dt)) this.path = [];
  }

  /** @returns false if something blocked it completely. */
  private walk(intent: MoveIntent, speed: number, dt: number): boolean {
    // stepPosition works in "share of a player's walking speed".
    const share = speed / WALK_SPEED;
    const next = stepPosition(this.state, { dx: intent.dx * share, dz: intent.dz * share }, dt, this.colliders);
    const moved = next.x !== this.state.x || next.z !== this.state.z;
    this.state.x = next.x;
    this.state.z = next.z;
    return moved;
  }

  /** Where it can walk farthest in a straight line: its first view shouldn't be a wall. */
  private openDirection(from: Point): number {
    let best = { angle: 0, free: -1 };
    for (let i = 0; i < LOOK_DIRECTIONS; i++) {
      const angle = (i / LOOK_DIRECTIONS) * 2 * Math.PI;
      let free = 0;
      while (free < LOOK_MAX && !isBlocked({ x: from.x + Math.sin(angle) * free, z: from.z + Math.cos(angle) * free }, this.colliders)) {
        free += 0.25;
      }
      if (free > best.free) best = { angle, free };
    }
    return best.angle;
  }

  private updateZone(): string | undefined {
    const zone = zoneAt(this.scenario, this.state.x, this.state.z)?.id;
    if (!zone || zone === this.state.zone) return undefined;
    this.state.zone = zone;
    return zone;
  }

  private checkReach(prey: readonly Prey[]): Prey | undefined {
    if (this.rest > 0) return undefined;
    const close = nearest(this.state, this.inMyRoom(prey));
    if (!close || Math.hypot(close.x - this.state.x, close.z - this.state.z) > REACH) return undefined;
    this.rest = REST_SECONDS;
    this.path = [];
    return close;
  }

  /** Same room only: otherwise it would notice or touch people through walls. */
  private inMyRoom(prey: readonly Prey[]): Prey[] {
    return prey.filter((p) => p.zone === this.state.zone);
  }

  private randomRoom(): ZoneDef {
    const others = this.scenario.zonas.filter((z) => z.id !== this.state.zone);
    return others[Math.floor(this.rng() * others.length)] ?? this.scenario.zonas[0];
  }
}

function centerOf(zone: ZoneDef): Point {
  return { x: zone.rect.x + zone.rect.ancho / 2, z: zone.rect.z + zone.rect.fondo / 2 };
}

function nearest<T extends Point>(from: Point, points: readonly T[]): T | undefined {
  const distance = (p: Point) => Math.hypot(p.x - from.x, p.z - from.z);
  return [...points].sort((a, b) => distance(a) - distance(b))[0];
}
