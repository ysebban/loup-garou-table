import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { TabletTable } from '../../src/game/game.messages.ts';
import { chaosBank } from '../../scripts/chaos-bank.ts';
import { Bank, type BankData, type Level, type Line } from '../../web/narration/chaos/bank.ts';
import { Director, type Stage } from '../../web/narration/chaos/director.ts';
import { Memory } from '../../web/narration/chaos/memory.ts';
import type { Spot } from '../../web/narration/chaos/gestures.ts';
import type { Seen } from '../../web/narration/chaos/moment.ts';
import { seeded } from './table.ts';

const SCRIPT = new URL('../../narration/chaos/', import.meta.url);
interface Written { id: string; texte: string; categorie: string; contextes: string[]; conditions: string[]; intensites: Line['levels']; rarete: Line['rarity']; suite?: { id: string; ordre: number }; voix?: Line['voice']; duree_estimee_s: { estelle: number; pierre: number } }
export const WRITTEN = JSON.parse(readFileSync(new URL('repliques.json', SCRIPT), 'utf8')) as { repliques: Written[]; categories: { id: string; file: string; tirage: 'file' | 'suite' | 'scene'; contextes: string[] }[] };

const BY_ID = new Map(WRITTEN.repliques.map((line) => [line.id, line]));
export const idOf = (url: string): string => url.slice(url.indexOf('/') + 1);
export const written = (url: string): Written => BY_ID.get(idOf(url))!;
export const categoryOf = (url: string): string => written(url).categorie;

// Les scénarios partagent les réglages sans relire toutes les prises à chaque partie.
let settings: BankData['settings'] | undefined;

/** Banque entière, comme si toutes les répliques étaient enregistrées avec leur durée estimée. */
export function fullBank(): Bank {
  settings ??= chaosBank(fileURLToPath(SCRIPT), () => '').settings;
  const lines: Line[] = WRITTEN.repliques.map((line) => ({
    id: line.id, category: line.categorie, contexts: line.contextes, conditions: line.conditions, levels: line.intensites, rarity: line.rarete,
    ...(line.suite && { suite: { id: line.suite.id, order: line.suite.ordre } }), ...(line.voix && { voice: line.voix }),
    takes: { estelle: { url: `estelle/${line.id}`, seconds: line.duree_estimee_s.estelle }, pierre: { url: `pierre/${line.id}`, seconds: line.duree_estimee_s.pierre } },
  }));
  return new Bank({ settings, categories: WRITTEN.categories.map(({ id, file, tirage }) => ({ id, file, draw: tirage })), lines });
}

/** Petite banque : une file, des répliques de deux secondes. */
export const smallBank = (lines: Partial<Line>[], categories: BankData['categories']): Bank => new Bank({
  settings: { modere: { night: [8, 14], event: 1, rest: 8, reactions: 6, rareEvery: 12, legendaryOneIn: 3 }, chaos: { night: [4, 8], event: 1, rest: 5, reactions: 12, rareEvery: 6, legendaryOneIn: 1 } },
  categories,
  lines: lines.map((line) => ({
    id: '', category: '', contexts: ['LOBBY'], conditions: [], levels: ['modere', 'chaos'], rarity: 'commune',
    takes: { estelle: { url: line.id!, seconds: 2 } }, ...line,
  })),
});

export interface Heard { at: number; id: string }

/** Régie sans haut-parleur, sur l'horloge simulée de node:test. */
export class SilentStage implements Stage {
  busy = false;
  quietSince = -Infinity;
  readonly played: Heard[] = [];
  readonly loaded: Heard[] = [];
  stops = 0;
  #end: ReturnType<typeof setTimeout> | undefined;

  load(takes: readonly { url: string }[]): void { for (const { url } of takes) this.loaded.push({ at: Date.now(), id: url }); }
  play(takes: readonly { url: string; seconds: number }[], started: () => void): void {
    if (this.busy) throw new Error('Deux répliques à la fois.');
    this.busy = true;
    for (const { url } of takes) this.played.push({ at: Date.now(), id: url });
    this.#end = setTimeout(() => this.#quiet(), takes.reduce((sum, { seconds }) => sum + seconds, 0) * 1000);
    started();
  }
  #quiet(): void {
    this.busy = false;
    this.quietSince = Date.now();
  }
  stop(): void {
    this.stops++;
    clearTimeout(this.#end);
    if (this.busy) this.#quiet();
  }
}

/** Mémoire de tablette, comme `localStorage`. */
export function shelf() {
  const kept = new Map<string, string>();
  return { get: (key: string) => kept.get(key) ?? null, set: (key: string, value: string) => { kept.set(key, value); } };
}

export function stageDirector({ bank = fullBank(), seed = 1, level = 'chaos' as Level, store = shelf() } = {}) {
  const stage = new SilentStage();
  const settings = { level, voice: 'estelle' as 'estelle' | 'pierre' | null };
  const memory = new Memory(store);
  const director = new Director({ bank, memory, stage, random: seeded(seed), voice: () => settings.voice, level: () => settings.level });
  return { director, stage, settings, memory, store };
}

export const useClock = (now = Date.UTC(2026, 0, 2, 18)): void => mock.timers.enable({ apis: ['setTimeout', 'Date'], now });

/** Avance par demi-seconde : un délai posé pendant l'avance part de la bonne heure. */
export function wait(seconds: number): void { for (let left = seconds * 1000; left > 0; left -= 500) mock.timers.tick(Math.min(left, 500)); }

/** Endroit touché, sur un décor qui a toutes ces zones. */
export const spot = (zone: string | null = null, element: string | null = null, card?: number): Spot =>
  ({ zone, element, scenery: ['lune', 'cloche', 'maisons', 'fenetres', 'ciel'], ...(card !== undefined && { card }) });

const table = {
  t: 'table' as const, code: 'ABCD', expected: 5, turn: 1, night: 0, title: '', text: '', paused: false, seconds: null,
  players: ['Ana', 'Bob', 'Cléo', 'Dan', 'Eve'].map((name, i) => ({ id: String(i), name, alive: true, online: true, muted: false, voteless: false })),
  history: [], human: false, electMayor: false, mayor: null, ballot: 'verdict' as const, tie: 'none' as const,
  sleepwalking: false, next: null, reveal: false as const, revealed: [],
};
/** Vue publique de table. Lire la saisie de nuit ou le texte de l'étape fait échouer le test. */
export const view = (changes: Partial<TabletTable> & { phase: TabletTable['phase'] }): Seen => sealed({ ...table, ...changes } as TabletTable);
export const sealed = (view: TabletTable): Seen => new Proxy(view, {
  get(target, key) {
    if (key === 'panel' || key === 'text') throw new Error(`Le Chaos a lu « ${key} ».`);
    return Reflect.get(target, key);
  },
});
