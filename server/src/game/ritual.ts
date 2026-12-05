import type { RitualState } from "../state.ts";

/** The group ritual as written in the story. */
export interface RitualDef {
  cuarto: string;
  rondas: number;
  /** Seconds to touch each symbol. */
  segundos: number;
  simbolos: string[];
}

/** "reparto": new symbols because someone connected or dropped; nobody's fault. */
export type RitualEvent = "empieza" | "reparto" | "ronda" | "falla" | "completo";

const MIN_SYMBOLS = 4;
/** Extra time for the first symbol of each deal: people have to read the TV and their phone. */
const READING_SECONDS = 6;
// A tap aimed at the previous deal must not break the new one.
const IGNORE_TAPS_SECONDS = 1;

/**
 * The ritual: the TV shows the ORDER, each phone secretly holds some of the symbols, and they
 * must be touched in that order. Nobody has the whole picture, so the table has to talk.
 * A mistake never says whose it was: suspicion is part of the game.
 */
export class Ritual {
  private hands = new Map<string, string[]>();
  private players = "";
  private sinceDeal = 0;
  private left = 0;
  private finished = false;

  /** @param rng injectable for tests; returns [0, 1). */
  constructor(
    private readonly state: RitualState,
    private readonly def: RitualDef,
    private readonly rng: () => number = Math.random,
  ) {
    this.state.round = 0;
    this.stop();
  }

  get complete(): boolean {
    return this.finished;
  }

  /** SECRET: only for that player's phone. */
  symbolsOf(id: string): readonly string[] {
    return this.hands.get(id) ?? [];
  }

  /** @param present everyone taking part, or null if someone is missing from the room. */
  tick(dt: number, present: readonly string[] | null): RitualEvent | null {
    if (this.finished) return null;
    if (!present) {
      if (!this.state.active) return null;
      // Walking out counts as a mistake: otherwise leaving would dodge every penalty.
      this.stop();
      return "falla";
    }
    const players = present.join();
    if (!this.state.active || players !== this.players) {
      const event = this.state.active ? "reparto" : "empieza";
      this.players = players;
      this.deal(present);
      return event;
    }
    this.sinceDeal += dt;
    this.left -= dt;
    return this.left > 0 ? null : this.fail();
  }

  /** @returns null if the tap was right but the round goes on, or if it doesn't count. */
  touch(id: string, symbol: unknown): RitualEvent | null {
    if (!this.state.active || this.sinceDeal < IGNORE_TAPS_SECONDS) return null;
    const position = this.state.order.indexOf(symbol as string);
    // Not theirs, or already touched (double tap).
    if (!this.symbolsOf(id).includes(symbol as string) || position < this.state.done) return null;
    if (position > this.state.done) return this.fail();
    this.state.done += 1;
    this.state.seconds = this.left = this.def.segundos;
    if (this.state.done < this.state.order.length) return null;
    this.state.round += 1;
    if (this.state.round < this.def.rondas) {
      this.deal([...this.hands.keys()]);
      return "ronda";
    }
    this.finished = true;
    this.stop();
    return "completo";
  }

  private fail(): RitualEvent {
    this.deal([...this.hands.keys()]);
    return "falla";
  }

  /** One symbol each at least, and one more every round. */
  private deal(players: readonly string[]): void {
    const order = this.shuffle(this.def.simbolos).slice(0, Math.max(MIN_SYMBOLS, players.length) + this.state.round);
    const seats = this.shuffle(players);
    this.hands = new Map(seats.map((id, seat) => [id, order.filter((_, i) => i % seats.length === seat).sort()]));
    this.state.order.clear();
    this.state.order.push(...order);
    this.state.done = 0;
    this.state.seconds = this.left = this.def.segundos + READING_SECONDS;
    this.state.active = true;
    this.sinceDeal = 0;
  }

  private stop(): void {
    this.state.active = false;
    this.state.order.clear();
    this.state.done = 0;
    this.state.seconds = 0;
    this.hands.clear();
  }

  private shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}
