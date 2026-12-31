/** Ce qui se trouve sous le doigt : une zone du décor, un élément de l'écran, ou rien de particulier. */
export interface Spot {
  readonly zone: string | null;
  readonly element: string | null;
  /** Rang d'une carte révélée. */
  readonly card?: number;
  /** Toutes les zones du décor affiché. */
  readonly scenery: readonly string[];
}

export type Gesture =
  /** `held` : durée de l'appui, en millisecondes. `x` : position horizontale. */
  | { readonly kind: 'tap'; readonly spot: Spot; readonly held: number; readonly x: number }
  | { readonly kind: 'hold'; readonly spot: Spot; readonly seconds: number }
  | { readonly kind: 'release' | 'stroke' | 'hand' | 'pinch' | 'turn' };

/** Paliers d'un doigt laissé en place, en secondes. Treize est un secret. */
export const HOLDS = [2, 5, 10, 13, 18, 28, 40] as const;
/** Au-delà, en pixels, le doigt ne tape plus : il glisse. */
const STILL = 14;
const STROKE = { distance: 80, ms: 600 };
const PINCH = 70;
const HAND = 4;

interface Finger { x: number; y: number; readonly fromX: number; readonly fromY: number; readonly at: number; readonly spot: Spot }

/** Transforme des contacts bruts en gestes. Il ne sait rien de la partie. */
export class Gestures {
  readonly #emit: (gesture: Gesture) => void;
  readonly #fingers = new Map<number, Finger>();
  #holds: ReturnType<typeof setTimeout>[] = [];
  #held = false;
  /** Écart de départ entre deux doigts. */
  #gap: number | null = null;
  /** Un geste à plusieurs doigts ne laisse pas de tapes derrière lui. */
  #spent = false;

  constructor(emit: (gesture: Gesture) => void) { this.#emit = emit; }

  down(id: number, x: number, y: number, spot: Spot): void {
    if (!this.#fingers.size) this.#spent = false;
    this.#fingers.set(id, { x, y, fromX: x, fromY: y, at: Date.now(), spot });
    this.#stopHolding();
    const { size } = this.#fingers;
    if (size === 1) {
      this.#holds = HOLDS.map((seconds) => setTimeout(() => {
        this.#held = true;
        this.#emit({ kind: 'hold', spot, seconds });
      }, seconds * 1000));
    }
    this.#gap = size === 2 ? this.#spread() : null;
    if (size === HAND) this.#once('hand');
  }

  move(id: number, x: number, y: number): void {
    const finger = this.#fingers.get(id);
    if (!finger) return;
    Object.assign(finger, { x, y });
    const distance = Math.hypot(x - finger.fromX, y - finger.fromY);
    if (distance > STILL) this.#stopHolding();
    if (this.#gap !== null && Math.abs(this.#spread() - this.#gap) > PINCH) this.#once('pinch');
    else if (this.#fingers.size === 1 && distance > STROKE.distance && Date.now() - finger.at > STROKE.ms) this.#once('stroke');
  }

  up(id: number): void {
    const finger = this.#fingers.get(id);
    if (!finger) return;
    this.#fingers.delete(id);
    const held = this.#held;
    this.#stopHolding();
    if (held || this.#spent || Math.hypot(finger.x - finger.fromX, finger.y - finger.fromY) > STILL) return;
    this.#emit({ kind: 'tap', spot: finger.spot, held: Date.now() - finger.at, x: finger.x });
  }

  /** Défilement repris par le navigateur, page quittée ou nuit : rien n'a eu lieu. */
  reset(): void {
    this.#fingers.clear();
    for (const timer of this.#holds) clearTimeout(timer);
    this.#holds = [];
    this.#held = false;
    this.#gap = null;
  }

  #once(kind: 'hand' | 'pinch' | 'stroke'): void {
    if (this.#spent) return;
    this.#spent = true;
    this.#emit({ kind });
  }

  #stopHolding(): void {
    for (const timer of this.#holds) clearTimeout(timer);
    this.#holds = [];
    if (this.#held) this.#emit({ kind: 'release' });
    this.#held = false;
  }

  #spread(): number {
    const [a, b] = [...this.#fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
}
