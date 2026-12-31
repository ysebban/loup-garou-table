import { type NamedLine, NAMED } from './narration.lines.ts';

/** Dit une phrase et rend sa prise en `data:`, ou null si la voix ne répond pas. */
export type Speak = (text: string) => Promise<string | null>;

/** Prises gardées au plus. Une prise fait environ 25 Ko : 10 Mo en tout. */
const KEPT = 400;
/** Phrases en attente au plus. Au-delà, le prénom reste à l'écran. */
const QUEUE = 120;

/** Phrases avec un prénom, dites dès l'arrivée du joueur. En mémoire seulement : rien n'est écrit. */
export class NameRepository {
  readonly #speak: Speak;
  /** Les plus anciennes d'abord. */
  readonly #takes = new Map<string, string>();
  readonly #waiting = new Map<string, Promise<string | null>>();
  #last: Promise<unknown> = Promise.resolve();

  constructor(speak: Speak) { this.#speak = speak; }

  /** Prépare toutes les phrases de ce prénom. Rend celle qui sert à l'écouter, ou null si la voix a échoué. */
  async prepare(spoken: string): Promise<string | null> {
    const [sample] = Object.values(NAMED).map((line) => this.#take(line(spoken)));
    return sample!;
  }

  /** Une prise par prénom, ou null s'il en manque une. */
  takes(line: NamedLine, spoken: readonly string[]): string[] | null {
    const found = spoken.map((name) => this.#takes.get(NAMED[line](name))).filter((take) => take !== undefined);
    return found.length && found.length === spoken.length ? found : null;
  }

  /** Une phrase à la fois : la voix ne va pas plus vite à plusieurs. */
  #take(text: string): Promise<string | null> {
    const known = this.#takes.get(text);
    if (known) return Promise.resolve(known);
    const waiting = this.#waiting.get(text);
    if (waiting) return waiting;
    if (this.#waiting.size >= QUEUE) return Promise.resolve(null);
    const take = this.#last.then(() => this.#speak(text)).catch(() => null).then((clip) => {
      this.#waiting.delete(text);
      if (clip) this.#takes.set(text, clip);
      for (const [old] of this.#takes) {
        if (this.#takes.size <= KEPT) break;
        this.#takes.delete(old);
      }
      return clip;
    });
    this.#waiting.set(text, take);
    this.#last = take;
    return take;
  }
}
