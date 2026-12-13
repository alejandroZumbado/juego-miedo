/**
 * What each player did during one game, kept SERVER-SIDE ONLY until the end.
 * During play the TV shows what someone does, never the result (design rule); at the end
 * everything is revealed at once so the table can talk it over (docs/PROPUESTA-JUEGO-COMPLETO.md, bloque 4).
 */

interface Deeds {
  found: string[];
  searched: number;
  given: number;
  doorsOpened: number;
  caught: number;
  roomsDiscovered: number;
  /** Seconds steering the monster (traitor). */
  monsterSeconds: number;
}

/** One player's line in the final reveal. Field names in Spanish: they travel to the client like the rest of the protocol. */
export interface PlayerSummary {
  id: string;
  nombre: string;
  personaje: string;
  encontro: string[];
  registros: number;
  entregas: number;
  puertas: number;
  alcanzado: number;
  descubrio: number;
  /** Whole seconds steering the monster; 0 = never did. */
  monstruo: number;
  /** Fun award for the table; absent when nobody stood out in anything. */
  titulo?: string;
}

/** Sent to TV and phones (message "resumen") when a game ends, and again on "listo" after a reload. */
export interface GameSummary {
  resultado: "ganada" | "perdida";
  minutos: number;
  jugadores: PlayerSummary[];
}

interface Award {
  titulo: string;
  score: (d: Deeds) => number;
}

// Gender-neutral on purpose: we never ask who is playing.
// Order = priority when one player wins several: the rarer, juicier ones first.
const AWARDS: readonly Award[] = [
  { titulo: "Las manos del monstruo", score: (d) => d.monsterSeconds },
  { titulo: "Imán del monstruo", score: (d) => d.caught },
  { titulo: "Ojo de lince", score: (d) => d.found.length },
  { titulo: "Alma generosa", score: (d) => d.given },
  { titulo: "Abre puertas", score: (d) => d.doorsOpened },
  { titulo: "Pies inquietos", score: (d) => d.roomsDiscovered },
  { titulo: "Manos inquietas", score: (d) => d.searched },
];

export class Chronicle {
  private readonly deeds = new Map<string, Deeds>();
  private elapsed = 0;

  tick(dt: number): void {
    this.elapsed += dt;
  }

  found(id: string, item: string): void {
    this.of(id).found.push(item);
  }
  searched(id: string): void {
    this.of(id).searched++;
  }
  gave(id: string): void {
    this.of(id).given++;
  }
  openedDoor(id: string): void {
    this.of(id).doorsOpened++;
  }
  caught(id: string): void {
    this.of(id).caught++;
  }
  discoveredRoom(id: string): void {
    this.of(id).roomsDiscovered++;
  }
  steeredMonster(id: string, dt: number): void {
    this.of(id).monsterSeconds += dt;
  }

  /** @param players everyone still seated, in seat order (who left mid-game isn't listed). */
  build(resultado: GameSummary["resultado"], players: readonly { id: string; nombre: string; personaje: string }[]): GameSummary {
    const titles = this.assignTitles(players.map((p) => p.id));
    return {
      resultado,
      minutos: Math.max(1, Math.round(this.elapsed / 60)),
      jugadores: players.map((p) => {
        const d = this.of(p.id);
        return {
          ...p,
          encontro: [...d.found],
          registros: d.searched,
          entregas: d.given,
          puertas: d.doorsOpened,
          alcanzado: d.caught,
          descubrio: d.roomsDiscovered,
          monstruo: Math.round(d.monsterSeconds),
          titulo: titles.get(p.id),
        };
      }),
    };
  }

  /** Each award goes to its single best player (ties: nobody), and each player gets at most one. */
  private assignTitles(ids: readonly string[]): Map<string, string> {
    const titles = new Map<string, string>();
    for (const award of AWARDS) {
      const scored = ids.filter((id) => !titles.has(id)).map((id) => ({ id, score: award.score(this.of(id)) }));
      const best = Math.max(0, ...scored.map((s) => s.score));
      const winners = scored.filter((s) => s.score === best);
      // A shared or zero "best" says nothing about anyone: skip it rather than pick at random.
      if (best > 0 && winners.length === 1) titles.set(winners[0].id, award.titulo);
    }
    return titles;
  }

  private of(id: string): Deeds {
    let d = this.deeds.get(id);
    if (!d) {
      d = { found: [], searched: 0, given: 0, doorsOpened: 0, caught: 0, roomsDiscovered: 0, monsterSeconds: 0 };
      this.deeds.set(id, d);
    }
    return d;
  }
}
