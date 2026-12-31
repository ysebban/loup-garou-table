import type { Voice } from '../../../src/narration/narration.lines.ts';

export const LEVELS = ['desactive', 'modere', 'chaos'] as const;
export type Level = (typeof LEVELS)[number];
export type Loud = Exclude<Level, 'desactive'>;

/** Prise enregistrée : son adresse et sa durée réelle, en secondes. */
export interface Take { readonly url: string; readonly seconds: number }

export interface Line {
  readonly id: string;
  readonly category: string;
  readonly contexts: readonly string[];
  /** Toutes doivent être vraies. Une condition inconnue rend la réplique muette. */
  readonly conditions: readonly string[];
  readonly levels: readonly Loud[];
  readonly rarity: 'commune' | 'rare' | 'legendaire';
  /** Histoire en plusieurs temps. */
  readonly suite?: { readonly id: string; readonly order: number };
  /** Voix imposée, dans une scène à deux voix. */
  readonly voice?: Voice;
  readonly takes: { readonly [voice in Voice]?: Take };
}

/** `file` : chaque réplique à son tour. `suite` : une phrase à la fois, dans l'ordre. `scene` : tout ou rien. */
export interface Category { readonly id: string; readonly file: string; readonly draw: 'file' | 'suite' | 'scene' }

export interface Settings {
  /** Écart entre deux répliques de nuit, en secondes. */
  readonly night: readonly [number, number];
  /** Chance qu'un événement soit commenté. */
  readonly event: number;
  /** Repos entre deux réponses pendant le débat, en secondes, et nombre de réponses au plus. */
  readonly rest: number;
  readonly reactions: number;
  /** Une rare devient due après ce nombre de répliques communes. */
  readonly rareEvery: number;
  /** Une partie sur combien a droit à une légendaire. */
  readonly legendaryOneIn: number;
}

/** Ce que la tablette télécharge : les seules répliques enregistrées, sans leur texte. */
export interface BankData {
  readonly settings: Readonly<Record<Loud, Settings>>;
  readonly categories: readonly Category[];
  readonly lines: readonly Line[];
}

export class Bank {
  readonly #lines = new Map<string, Line>();
  readonly #categories = new Map<string, Category>();
  readonly #byCategory = new Map<string, Line[]>();
  readonly settings: BankData['settings'];

  constructor({ settings, categories, lines }: BankData) {
    this.settings = settings;
    for (const category of categories) this.#categories.set(category.id, category);
    for (const line of lines) {
      if (!this.#categories.has(line.category)) continue;
      this.#lines.set(line.id, line);
      const group = this.#byCategory.get(line.category);
      if (group) group.push(line);
      else this.#byCategory.set(line.category, [line]);
    }
    for (const group of this.#byCategory.values()) group.sort((a, b) => (a.suite?.order ?? 0) - (b.suite?.order ?? 0));
  }

  get empty(): boolean { return !this.#lines.size; }
  line(id: string): Line | undefined { return this.#lines.get(id); }
  category(id: string): Category | undefined { return this.#categories.get(id); }
  /** Répliques d'une catégorie. Celles d'une suite ou d'une scène sont dans l'ordre. */
  linesOf(category: string): readonly Line[] { return this.#byCategory.get(category) ?? []; }
  /** Catégories qui partagent une file. */
  sharing(file: string): Category[] { return [...this.#categories.values()].filter((c) => c.file === file && this.#byCategory.has(c.id)); }

  /** Réplique à entendre d'abord, dans une histoire en plusieurs temps. */
  before({ category, suite }: Line): string | undefined {
    return suite && this.linesOf(category).findLast((l) => l.suite?.id === suite.id && l.suite.order < suite.order)?.id;
  }
}
