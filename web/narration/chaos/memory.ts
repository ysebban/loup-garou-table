import type { Winner } from '../../../src/game/game.model.ts';
import type { Turns } from './rota.ts';

/** Ce que la tablette retient d'une partie à l'autre. Aucun prénom, aucun rôle. */
export interface Notes {
  files: Record<string, Turns>;
  /** Dernier rang entendu dans chaque suite commencée. */
  suites: Record<string, number>;
  /** Répliques communes depuis la dernière rare. */
  sinceRare: number;
  game: {
    code: string;
    heard: string[];
    /** Tirages faits une fois au début de la partie, de 0 à 1. */
    luck: { legendary: number; duet: number };
    /** Files qui ne parlent qu'une fois par partie et l'ont déjà fait. */
    spent: string[];
  };
  evening: {
    at: number; games: number; ended: string; winner: Winner | null; streak: number; heard: string[];
    /** Un autre soir a déjà eu lieu sur cette tablette. */
    returning: boolean;
    /** Contacts du décor, pour les secrets. */
    taps: number; bells: number; visited: string[]; found: string[];
  };
}

const newEvening = (at: number, returning: boolean): Notes['evening'] =>
  ({ at, games: 0, ended: '', winner: null, streak: 0, heard: [], returning, taps: 0, bells: 0, visited: [], found: [] });

export interface Shelf { get(key: string): string | null; set(key: string, value: string): void }

const KEY = 'lg.chaos.memoire';
/** Au-delà, en millisecondes, une autre soirée commence. */
const EVENING_GAP = 6 * 60 * 60 * 1000;

export class Memory {
  readonly notes: Notes;
  readonly #shelf: Shelf;

  constructor(shelf: Shelf) {
    this.#shelf = shelf;
    this.notes = {
      files: {}, suites: {}, sinceRare: 0,
      game: { code: '', heard: [], luck: { legendary: 1, duet: 1 }, spent: [] },
      evening: newEvening(0, false),
    };
    // Des notes illisibles ne valent pas une panne : on repart de zéro.
    try {
      const { game, evening, ...rest } = JSON.parse(shelf.get(KEY) ?? '{}') as Partial<Notes>;
      Object.assign(this.notes, rest);
      Object.assign(this.notes.game, game);
      Object.assign(this.notes.evening, evening);
    } catch { /* premières notes */ }
  }

  save(): void { this.#shelf.set(KEY, JSON.stringify(this.notes)); }

  /** À chaque vue. Rien ne s'efface dans les files quand une partie commence. */
  table(code: string, now: number, random: () => number): void {
    const { notes } = this;
    if (now - notes.evening.at > EVENING_GAP) notes.evening = newEvening(now, notes.evening.at > 0);
    notes.evening.at = now;
    if (notes.game.code === code) return;
    notes.game = { code, heard: [], luck: { legendary: random(), duet: random() }, spent: [] };
    this.save();
  }

  /** Fin de partie, comptée une seule fois même si la page est rechargée. */
  ended(code: string, winner: Winner): void {
    const { evening } = this.notes;
    if (evening.ended === code) return;
    evening.streak = evening.winner === winner ? evening.streak + 1 : 1;
    Object.assign(evening, { ended: code, winner, games: evening.games + 1 });
    this.save();
  }
}
