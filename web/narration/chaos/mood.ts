export type Temper = 'calm' | 'provoked' | 'hammered';

const CALMING_MS = 20_000;
const PROVOKED = { taps: 3, ms: 6000 };
const HAMMERED = { taps: 8, ms: 2000 };
/** Progressions finies d'affilée avant de bouder. */
const PATIENCE = 2;
export const SULK_MS = 40_000;

/** Humeur du narrateur pendant la soirée. Elle ne change qu'au jour : la nuit, aucun geste ne lui parvient. */
export class Mood {
  #score = 0;
  #since = 0;
  #taps: number[] = [];
  #provoked = false;
  #finished = 0;
  #sulkUntil = 0;

  /** `playful` : il répond à cet endroit par une histoire suivie, ce n'est pas de la provocation. */
  tap(now: number, playful: boolean): Temper {
    this.#calm(now);
    this.#score++;
    this.#taps = [...this.#taps, now].filter((at) => now - at < PROVOKED.ms);
    if (this.#taps.filter((at) => now - at < HAMMERED.ms).length >= HAMMERED.taps) {
      this.#score += 3;
      this.#taps = [];
      this.#provoked = true;
      return 'hammered';
    }
    if (!playful && this.#taps.length >= PROVOKED.taps) this.#provoked = true;
    return this.#provoked && !playful ? 'provoked' : 'calm';
  }

  /** Vrai si la caresse a calmé quelque chose. */
  stroke(now: number): boolean {
    this.#calm(now);
    const cross = this.#provoked || this.sulking(now);
    this.#score = Math.max(0, this.#score - 3);
    if (this.#score < PROVOKED.taps) this.#provoked = false;
    if (this.sulking(now)) this.reconcile();
    return cross;
  }

  /** Une progression vient d'être dite jusqu'au bout. */
  finished(): void { this.#finished++; }
  get fedUp(): boolean { return this.#finished >= PATIENCE; }
  sulk(now: number): void { this.#sulkUntil = now + SULK_MS; }
  sulking(now: number): boolean { return now < this.#sulkUntil; }

  reconcile(): void {
    this.#score = 0;
    this.#finished = 0;
    this.#sulkUntil = 0;
    this.#provoked = false;
    this.#taps = [];
  }

  #calm(now: number): void {
    const steps = Math.floor((now - this.#since) / CALMING_MS);
    if (steps > 0) {
      this.#score = Math.max(0, this.#score - steps);
      if (this.#score < PROVOKED.taps) {
        this.#provoked = false;
        this.#finished = 0;
      }
    }
    this.#since = now;
  }
}
