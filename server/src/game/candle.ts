import type { ScareType } from "./scares.ts";

/** What can make the candle lose a piece at once: the monster catching someone, a broken ritual, or a scare. */
export type CandleHit = "monstruo" | "ritual" | ScareType;

/** The candle as written in the story. SECRET: the table only ever sees how tall it is. */
export interface CandleDef {
  /** How long it lasts if nothing speeds it up. */
  minutos: number;
  /** Burning speed while the monster is in the house (1 = normal). */
  ritmoConMonstruo: number;
  /** Seconds lost at once, by event. */
  pierde: Partial<Record<CandleHit, number>>;
}

// The flame stays tall this long after a hit, so people look up in time to see it.
const FLARE_SECONDS = 5;
/** Height (%) at which the narrator warns: there is no clock, so these are the only words about time. */
const WARNINGS = [
  { at: 50, line: "velaMitad" },
  { at: 20, line: "velaPoco" },
  { at: 7, line: "velaCasi" },
] as const;

export type CandleWarning = (typeof WARNINGS)[number]["line"];

/** The game's hidden clock (no visible timer: Alejandro, 2026-12-03). When it goes out, everyone loses. */
export class Candle {
  private readonly total: number;
  private left: number;
  private flare = 0;
  private warned = 0;

  constructor(private readonly def: CandleDef) {
    this.total = def.minutos * 60;
    this.left = this.total;
  }

  /** 0–100, rounded up: it only reads 0 once it's really out. */
  get height(): number {
    return Math.ceil((this.left / this.total) * 100);
  }

  /** @returns a warning the moment the candle gets that low; null otherwise. */
  tick(dt: number, monsterInside: boolean): CandleWarning | null {
    this.flare = Math.max(0, this.flare - dt);
    this.burn(dt * (monsterInside ? this.def.ritmoConMonstruo : 1));
    let warning: CandleWarning | null = null;
    // A big hit can skip a mark: only the latest one is said.
    while (this.warned < WARNINGS.length && this.height <= WARNINGS[this.warned].at) warning = WARNINGS[this.warned++].line;
    return this.left > 0 ? warning : null;
  }

  /** @returns false if the story doesn't make the candle suffer from this. */
  hit(cause: CandleHit): boolean {
    const seconds = this.def.pierde[cause];
    if (!seconds) return false;
    this.burn(seconds);
    this.flare = FLARE_SECONDS;
    return true;
  }

  /** Whether the flame should look restless right now. */
  isFast(monsterInside: boolean): boolean {
    return this.flare > 0 || (monsterInside && this.def.ritmoConMonstruo > 1);
  }

  private burn(seconds: number): void {
    this.left = Math.max(0, this.left - seconds);
  }
}
