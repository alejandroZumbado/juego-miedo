import type { ScareType } from "./scares.ts";

/**
 * Lines the TV narrator SAYS OUT LOUD (message "locucion"). PUBLIC: never mention loot,
 * secret goals or who steers the monster. {cuarto}/{nombre} are filled in by the caller.
 */
const LINES = {
  inicio: [
    "Las puertas se cierran tras ustedes. Empieza la noche.",
    "El cerrojo gira solo. La mansión ya sabe que están aquí.",
  ],
  silencio: [
    "La casa escucha. Hablen bajo.",
    "Hace rato que nadie mira hacia atrás.",
    "El reloj sigue andando. Nadie le ha dado cuerda en años.",
    "Cuenten cuántos son. Cuenten otra vez.",
    "Alguien dejó una vela encendida. No fue ninguno de ustedes.",
    "Las tablas crujen aunque nadie camine.",
  ],
  solo: ["{nombre} está a solas en {cuarto}. O eso cree.", "Nadie acompaña a {nombre} en {cuarto}."],
  descubre: ["{nombre} abre {cuarto}. Huele a encierro."],
  abrePuerta: ["{nombre} gira la llave. La puerta de {cuarto} cede.", "{nombre} abre {cuarto}. Alguien la había cerrado por algo."],
  monstruoLlega: ["Algo acaba de despertar en la mansión.", "Hay un par de pies de más en esta casa."],
  monstruoCerca: [
    "Algo entra en {cuarto}. No corran. Todavía.",
    "En {cuarto} ha dejado de oírse el viento.",
    "Quien esté en {cuarto}, que no se dé la vuelta.",
  ],
  monstruoAlcanza: ["Algo helado roza a {nombre}.", "{nombre} siente una mano que no es de nadie."],
  monstruoSeVa: ["La casa vuelve a respirar. Por ahora."],
  velaCorre: ["La vela arde más deprisa.", "La llama de la vela se estira, inquieta."],
  velaPierde: ["La vela se encoge de golpe.", "La cera cae a chorros."],
  velaMitad: ["Queda media vela."],
  velaPoco: ["La vela ya es más charco que cera. Dense prisa."],
  velaCasi: ["La llama tiembla. Le queda un suspiro."],
  ritualEmpieza: ["El círculo está completo. Toquen los símbolos en este orden, y que nadie salga."],
  ritualRonda: ["La casa se queja. Sigan.", "Algo araña el suelo desde abajo. Otra vez."],
  // Never says who: suspicion is part of the game.
  ritualFalla: ["El círculo se rompe. Empiecen otra vez.", "Alguien falló. La casa no dirá quién."],
  golpe: ["Algo golpea las paredes de {cuarto}.", "Tres golpes en {cuarto}. Desde dentro del muro."],
  susurro: ["Un susurro recorre {cuarto}.", "Alguien dice un nombre en {cuarto}."],
  portazo: ["Una puerta se cierra de golpe cerca de {cuarto}."],
  apagon: ["Las luces de {cuarto} se apagan un instante.", "{cuarto} se queda a oscuras."],
  pasos: ["Se oyen pasos en {cuarto}, y no son de nadie.", "Alguien camina en {cuarto}. Nadie se ha movido."],
} satisfies Record<ScareType, string[]> & Record<string, string[]>;

export type LineKind = keyof typeof LINES;

// Seconds without the narrator speaking before it fills the silence (a range, so it isn't predictable).
const SILENCE_MIN = 45;
const SILENCE_EXTRA = 35;

/** Picks what the narrator says and notices when it has been quiet for too long. */
export class Narrator {
  private readonly lastByKind = new Map<LineKind, string>();
  private silenceLeft = SILENCE_MIN;

  /** @param rng injectable for tests; returns [0, 1). */
  constructor(private readonly rng: () => number = Math.random) {}

  /** A line of that kind with its blanks filled; avoids repeating the previous one if there's a choice. */
  line(kind: LineKind, words: { nombre?: string; cuarto?: string } = {}): string {
    const all: readonly string[] = LINES[kind];
    const options = all.length > 1 ? all.filter((l) => l !== this.lastByKind.get(kind)) : all;
    const template = options[Math.floor(this.rng() * options.length)];
    this.lastByKind.set(kind, template);
    // Function replacers: a player named "$&" must not be read as a replacement pattern.
    const text = template.replace("{nombre}", () => words.nombre ?? "").replace(/(de )?\{cuarto\}/, (_, de = "") => {
      // Spanish contraction: "de el ático" → "del ático".
      return `${de}${words.cuarto ?? ""}`.replace(/^de el /, "del ");
    });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** Call whenever something is said, so silence is counted from there. */
  spoke(): void {
    this.silenceLeft = SILENCE_MIN + this.rng() * SILENCE_EXTRA;
  }

  /** @returns true when it's time to fill the silence. */
  tick(dt: number): boolean {
    this.silenceLeft -= dt;
    return this.silenceLeft <= 0;
  }
}
