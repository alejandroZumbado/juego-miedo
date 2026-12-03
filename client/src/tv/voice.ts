const STORAGE_KEY = "juego-miedo:voz";
// Slow and low: the browser's stock voice sounds like a GPS otherwise.
const RATE = 0.88;
const PITCH = 0.7;
// Reading time when there's no voice (or it's off), and safety net if the browser never reports the end.
const MIN_MS = 3500;
const MS_PER_CHAR = 90;
const PAUSE_MS = 500;
// Older lines are stale by the time they'd be said.
const MAX_WAITING = 2;

export interface NarratorUi {
  line: HTMLElement;
  toggle: HTMLButtonElement;
  /** Lowers the background while speaking. */
  duck(seconds: number): void;
}

/**
 * The narrator: shows each line and says it with the browser's own Spanish voice (free, no
 * downloads). One at a time. If the browser has no voice, the text still works on its own.
 */
export class NarratorVoice {
  private readonly waiting: string[] = [];
  private speaking = false;
  private on = localStorage.getItem(STORAGE_KEY) !== "no";

  constructor(private readonly ui: NarratorUi) {
    ui.toggle.hidden = !("speechSynthesis" in window);
    ui.toggle.addEventListener("click", () => this.setOn(!this.on));
    this.setOn(this.on);
  }

  say(text: string): void {
    this.waiting.push(text);
    while (this.waiting.length > MAX_WAITING) this.waiting.shift();
    if (!this.speaking) void this.run();
  }

  private setOn(on: boolean): void {
    this.on = on;
    this.ui.toggle.setAttribute("aria-pressed", String(on));
    localStorage.setItem(STORAGE_KEY, on ? "si" : "no");
    if (!on) window.speechSynthesis?.cancel();
  }

  private async run(): Promise<void> {
    this.speaking = true;
    for (let text = this.waiting.shift(); text; text = this.waiting.shift()) {
      this.ui.line.textContent = text;
      const readingMs = Math.max(MIN_MS, text.length * MS_PER_CHAR);
      if (this.on && "speechSynthesis" in window) {
        this.ui.duck(readingMs / 1000);
        await Promise.race([speak(text), wait(readingMs * 2)]);
        await wait(PAUSE_MS);
      } else await wait(readingMs);
    }
    this.speaking = false;
  }
}

/** Resolves when it finishes; also on error (e.g. blocked until the first click), since the text is on screen. */
function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = spanishVoice();
    utterance.lang = utterance.voice?.lang ?? "es-MX";
    utterance.rate = RATE;
    utterance.pitch = PITCH;
    utterance.onend = () => resolve();
    utterance.onerror = (e) => {
      console.debug("El navegador no pudo decir la frase:", e.error);
      // A blocked voice fails at once: keep the line readable before the next one.
      setTimeout(resolve, MIN_MS);
    };
    speechSynthesis.speak(utterance);
  });
}

/** Best Spanish voice installed: Latin American first, and the more natural online ones. */
function spanishVoice(): SpeechSynthesisVoice | null {
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|online|google/i.test(v.name) ? 2 : 0) + (/^es[-_](MX|US|419|CR|CO|AR)/i.test(v.lang) ? 1 : 0);
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es"));
  return voices.sort((a, b) => score(b) - score(a))[0] ?? null;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
