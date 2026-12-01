import type { Clock, Delayed } from "colyseus";
import type { MansionState } from "../state.ts";

export interface RoundTiming {
  choosingSeconds: number;
  resolvingSeconds: number;
}

/**
 * NOT WIRED since the switch to real time (2026-11-30): kept on purpose as the base
 * for timed votes (choose secretly → reveal). Its phase names will change then.
 *
 * Drives the round loop and its timers; knows nothing about game rules.
 * The room plugs the rules in via `onResolve` (apply every planned action).
 */
export class RoundController {
  private ticker: Delayed | null = null;
  private pause: Delayed | null = null;

  constructor(
    private readonly clock: Clock,
    private readonly state: MansionState,
    private readonly timing: RoundTiming,
    private readonly onResolve: () => void,
  ) {
    state.phase = "espera";
    // Schema numbers start undefined, not 0: `round += 1` would give NaN.
    state.round = 0;
    state.secondsLeft = 0;
  }

  /** TV pressed "Empezar". Ignored if already running (double taps). */
  start(): boolean {
    if (this.state.phase !== "espera") return false;
    this.beginChoosing();
    return true;
  }

  /**
   * Ends the choosing phase early once every CONNECTED player chose.
   * Disconnected players don't block the table; they just "wait" this round.
   */
  checkEarlyFinish(): void {
    if (this.state.phase !== "eligiendo") return;
    const connected = [...this.state.players.values()].filter((p) => p.connected);
    if (connected.length > 0 && connected.every((p) => p.hasChosen)) this.finishChoosing();
  }

  private beginChoosing(): void {
    this.state.round += 1;
    this.state.phase = "eligiendo";
    this.state.secondsLeft = this.timing.choosingSeconds;
    for (const player of this.state.players.values()) player.hasChosen = false;
    this.ticker = this.clock.setInterval(() => {
      this.state.secondsLeft = Math.max(0, this.state.secondsLeft - 1);
      if (this.state.secondsLeft === 0) this.finishChoosing();
    }, 1000);
  }

  private finishChoosing(): void {
    this.ticker?.clear();
    this.ticker = null;
    this.state.phase = "resolviendo";
    this.state.secondsLeft = 0;
    this.onResolve();
    // Short pause so the table can read the narration before the next round.
    this.pause = this.clock.setTimeout(() => this.beginChoosing(), this.timing.resolvingSeconds * 1000);
  }

  dispose(): void {
    this.ticker?.clear();
    this.pause?.clear();
  }
}
