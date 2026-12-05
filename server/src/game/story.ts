import ultimaVela from "../data/capsula-ultima-vela.json" with { type: "json" };
import { MONSTER_ORDERS, type MonsterOrder } from "./monster.ts";
import type { CandleDef } from "./candle.ts";
import type { RitualDef } from "./ritual.ts";
import type { LockDef } from "./doors.ts";
import { SCARE_TYPES } from "./scares.ts";
import type { Scenario } from "./scenario.ts";

/** Phones per game. */
export const MAX_PLAYERS = 10;

/** Without progress for this long, the narrator gives the next hint (casual players get stuck; VALIDACION.md §3). */
const HINT_SECONDS = 60;

/**
 * What completes a step. Only `objetos`: the group holds them all, anywhere. Only `cuarto`:
 * someone has been there. Both: the players in that room carry them all between them.
 */
export interface StepGoal {
  objetos?: string[];
  cuarto?: string;
  /** Only this: the group finished the ritual. */
  ritual?: boolean;
}

export interface StoryStep {
  /** Shown on every phone until the step is done. */
  objetivo: string;
  cumple: StepGoal;
  /** Said out loud by the TV, in order, one per HINT_SECONDS. PUBLIC: never say who has what. */
  pistas?: string[];
  /** Monster order given when the step is completed. */
  monstruo?: MonsterOrder;
}

/** A capsule: the story told in a mansion. Where its items are hidden lives in the mansion's furniture. */
export interface Story {
  nombre: string;
  /** Item name → what its owner reads in the inventory. SECRET: only sent to whoever holds it. */
  textos: Record<string, string>;
  vela: CandleDef;
  /** Said by the narrator when the candle goes out. */
  derrota: string;
  /** Said when the last step is completed. */
  victoria: string;
  ritual: RitualDef;
  /** Doors that start locked. */
  cerraduras: LockDef[];
  pasos: StoryStep[];
}

/** What the story needs to know about the game to judge a step. */
export interface StoryWorld {
  visited(zoneId: string): boolean;
  /** Items held by the players in that room, or by everyone if omitted. */
  carried(zoneId?: string): ReadonlySet<string>;
  ritualComplete(): boolean;
}

/**
 * @throws Error listing every room, item or order that doesn't exist: a typo would
 *   otherwise leave the group stuck mid-game on a step nobody can complete.
 */
export function loadStory(scenario: Scenario): Story {
  // Cast: JSON imports type `monstruo` as plain string; checked below.
  const story = ultimaVela as Story;
  const items = new Set(scenario.zonas.flatMap((z) => z.muebles.flatMap((f) => f.objetos ?? [])));
  const rooms = new Set(scenario.zonas.map((z) => z.id));
  const errors: string[] = [];
  if (!(story.vela.minutos > 0)) errors.push("la vela debe durar más de 0 minutos");
  if (!rooms.has(story.ritual.cuarto)) errors.push(`ritual: cuarto desconocido "${story.ritual.cuarto}"`);
  // The last round needs one symbol per player plus one per earlier round.
  const symbolsNeeded = MAX_PLAYERS + story.ritual.rondas - 1;
  if (new Set(story.ritual.simbolos).size < symbolsNeeded) errors.push(`ritual: hacen falta ${symbolsNeeded} símbolos distintos`);
  for (const cause of Object.keys(story.vela.pierde)) {
    if (cause !== "monstruo" && cause !== "ritual" && !SCARE_TYPES.some((t) => t === cause)) errors.push(`vela: causa desconocida "${cause}"`);
  }
  for (const item of [...Object.keys(story.textos), ...story.cerraduras.map((c) => c.llave), ...story.pasos.flatMap((s) => s.cumple.objetos ?? [])]) {
    if (!items.has(item)) errors.push(`objeto "${item}" no está en ningún mueble`);
  }
  for (const { objetivo, cumple, monstruo } of story.pasos) {
    if (cumple.cuarto !== undefined && !rooms.has(cumple.cuarto)) errors.push(`"${objetivo}": cuarto desconocido "${cumple.cuarto}"`);
    if (!cumple.cuarto && !cumple.objetos?.length && !cumple.ritual) errors.push(`"${objetivo}": "cumple" está vacío`);
    if (monstruo !== undefined && !MONSTER_ORDERS.includes(monstruo)) errors.push(`"${objetivo}": orden de monstruo desconocida "${monstruo}"`);
  }
  if (errors.length > 0) throw new Error(`Historia "${story.nombre}" inválida:\n- ${errors.join("\n- ")}`);
  return story;
}

/** Where the group is in the story. Steps never go back, even if an item is lost later. */
export class StoryProgress {
  private index = 0;
  private hintsGiven = 0;
  private sinceProgress = 0;

  constructor(private readonly story: Story) {}

  get objective(): string {
    return this.story.pasos[this.index]?.objetivo ?? "";
  }

  /** The current step is the ritual. */
  get needsRitual(): boolean {
    return this.story.pasos[this.index]?.cumple.ritual ?? false;
  }

  /** Every step done: the group won. */
  get finished(): boolean {
    return this.index >= this.story.pasos.length;
  }

  /**
   * Completes every step already satisfied (the group may find things out of order).
   * @returns the steps just completed, usually none.
   */
  advance(world: StoryWorld): StoryStep[] {
    const start = this.index;
    while (isDone(this.story.pasos[this.index]?.cumple, world)) this.index++;
    if (this.index > start) {
      this.hintsGiven = 0;
      this.sinceProgress = 0;
    }
    return this.story.pasos.slice(start, this.index);
  }

  /** @returns a hint for the current step when it's time for one; null otherwise. */
  tickHints(dt: number): string | null {
    this.sinceProgress += dt;
    if (this.sinceProgress < HINT_SECONDS * (this.hintsGiven + 1)) return null;
    return this.story.pasos[this.index]?.pistas?.[this.hintsGiven++] ?? null;
  }
}

function isDone(goal: StepGoal | undefined, world: StoryWorld): boolean {
  if (!goal) return false; // Past the last step.
  if (goal.ritual) return world.ritualComplete();
  if (!goal.objetos) return goal.cuarto !== undefined && world.visited(goal.cuarto);
  const carried = world.carried(goal.cuarto);
  return goal.objetos.every((item) => carried.has(item));
}
