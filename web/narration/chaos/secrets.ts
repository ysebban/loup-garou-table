import type { Spot } from './gestures.ts';
import type { Notes } from './memory.ts';

/** Catégorie et condition de chaque secret. Rien ne les annonce. */
export const SECRETS = {
  door: ['secret-toctoc', 'secret:toc-toc-toctoc-toc'],
  recipe: ['secret-lune-loup', 'secret:lune-loup-lune'],
  tour: ['tour-village', 'secret:tour-du-village'],
  sos: ['secret-sos', 'secret:sos'],
  clock: ['secret-treize-cloches', 'secret:treize-cloches'],
  moon: ['secret-lune-13', 'secret:lune-treize-secondes'],
  windows: ['secret-fenetres', 'secret:fenetres-en-ordre'],
  sorry: ['secret-politesse', 'secret:caresse-apres-bouderie'],
  rehab: ['secret-patience', 'secret:sevrage'],
  hundredth: ['secret-cent', 'secret:centieme-tape'],
} as const;
export type Secret = keyof typeof SECRETS;

interface Tap { readonly at: number; readonly held: number; readonly place: string | null; readonly x: number }

const recent = (taps: readonly Tap[], count: number, ms: number): readonly Tap[] | null => {
  const last = taps.slice(-count);
  return last.length === count && last.at(-1)!.at - last[0]!.at < ms ? last : null;
};

/** Toc, toc-toc, toc, toc : noire, deux croches, deux noires. */
function knocks(taps: readonly Tap[]): boolean {
  const last = recent(taps, 5, 3000);
  if (!last) return false;
  const gaps = last.slice(1).map(({ at }, i) => at - last[i]!.at);
  const beat = gaps.reduce((sum, gap) => sum + gap, 0) / 3;
  return beat > 250 && [1, 0.5, 0.5, 1].every((length, i) => Math.abs(gaps[i]! - length * beat) < beat * 0.2);
}

const morse = (taps: readonly Tap[]): boolean =>
  !!recent(taps, 9, 12_000)?.every(({ held }, i) => (i >= 3 && i < 6 ? held > 350 : held < 250));

/** Reconnaît les séquences cachées. Les comptes de la soirée vivent dans les notes de la tablette. */
export class Secrets {
  #taps: Tap[] = [];

  tap(at: number, held: number, x: number, { zone, element, scenery }: Spot, evening: Notes['evening']): Secret | null {
    // Le loup du titre remplace celui du décor, que les scènes de jour ne montrent pas.
    const place = zone ?? (element === 'logo' ? 'loup' : null);
    this.#taps = [...this.#taps, { at, held, place, x }].slice(-9);
    evening.taps++;
    if (zone === 'cloche') evening.bells++;
    if (zone && !evening.visited.includes(zone)) evening.visited.push(zone);
    if (evening.taps === 100) return 'hundredth';
    if (zone === 'cloche' && evening.bells === 13) return 'clock';
    if (morse(this.#taps)) return 'sos';
    if (knocks(this.#taps)) return 'door';
    if (recent(this.#taps, 3, 8000)?.map((tap) => tap.place).join() === 'lune,loup,lune') return 'recipe';
    const windows = recent(this.#taps, 4, 8000);
    if (windows?.every((tap, i) => tap.place === 'fenetres' && (!i || tap.x > windows[i - 1]!.x + 5))) return 'windows';
    if (scenery.length > 4 && scenery.every((name) => evening.visited.includes(name))) return 'tour';
    return null;
  }
}
