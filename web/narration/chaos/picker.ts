import type { Voice } from '../../../src/narration/narration.lines.ts';
import type { Bank, Category, Line, Loud, Take } from './bank.ts';
import type { Memory } from './memory.ts';
import { type Facts, holds } from './moment.ts';
import { Rota } from './rota.ts';

export interface Request {
  /** Catégories, de la plus à la moins importante. */
  readonly from: readonly string[];
  readonly contexts: readonly string[];
  readonly facts: Facts;
  readonly level: Loud;
  readonly voice: Voice;
  /** Durée au plus, en secondes. */
  readonly room: number;
  /** Seules les répliques qui portent cette condition conviennent. */
  readonly must?: string;
  /** Un secret trouvé passe hors tour, une fois par soirée, avec toutes ses phrases. */
  readonly secret?: boolean;
}

/** Réplique choisie et gardée. Elle ne compte comme entendue qu'une fois le son parti. */
export interface Choice {
  readonly category: string;
  readonly takes: readonly Take[];
  readonly seconds: number;
  /** Dernière phrase d'une suite. */
  readonly last: boolean;
  started(): void;
  /** Jamais lancée : elle retrouve sa place. */
  release(): void;
}

/** Silence entre deux phrases d'une scène, en secondes. */
export const BEAT = 0.25;
/** Files dont une partie n'entend qu'un passage, et files qu'une soirée n'entend pas deux fois. Les rares non plus ne reviennent pas le même soir. */
const ONCE_A_GAME = ['feuilleton', 'duo'];
const ONCE_AN_EVENING = ['heure', 'effectif', 'parties'];
/** Une partie sur combien a droit à une scène à deux voix. */
const DUET_ONE_IN = 6;

/** Fait passer les répliques à tour de rôle, et décide quand une rare ou une légendaire s'y glisse. */
export class Picker {
  readonly #bank: Bank;
  readonly #memory: Memory;
  readonly #random: () => number;
  readonly #rotas = new Map<string, Rota>();
  /** Rangs des répliques gardées pour plus tard. Un calendrier entier est réservé d'un coup : elles comptent déjà. */
  readonly #held: Line['rarity'][] = [];

  constructor(bank: Bank, memory: Memory, random: () => number) {
    this.#bank = bank;
    this.#memory = memory;
    this.#random = random;
  }

  choose(request: Request): Choice | null {
    const files = [...new Set(request.from.map((id) => this.#bank.category(id)?.file).filter((file) => file !== undefined))];
    const { sinceRare, game } = this.#memory.notes;
    const held = (rank: Line['rarity']) => this.#held.filter((r) => r === rank).length;
    const { rareEvery, legendaryOneIn } = this.#bank.settings[request.level];
    const legendary = game.luck.legendary < 1 / legendaryOneIn && !game.spent.includes('legendaire') && !held('legendaire');
    const ranks: Line['rarity'][] = request.secret ? ['commune', 'rare', 'legendaire'] : [...(legendary ? ['legendaire' as const] : []), ...(!held('rare') && sinceRare + held('commune') >= rareEvery ? ['rare' as const] : []), 'commune'];
    for (const rank of ranks) {
      for (const file of files) {
        const choice = this.#fromFile(file, rank, request);
        if (choice) return choice;
      }
    }
    return null;
  }

  /** La prochaine phrase de cette file ouvrira une suite, au lieu de continuer celle qui était commencée. */
  rewind(file: string): void {
    const { suites } = this.#memory.notes;
    for (const { id } of this.#bank.sharing(file)) {
      if (!(id in suites)) continue;
      delete suites[id];
      this.#rotas.get(file)?.played(id);
    }
  }

  #fromFile(file: string, rank: Line['rarity'], request: Request): Choice | null {
    const { notes } = this.#memory;
    if (ONCE_A_GAME.includes(file) && notes.game.spent.includes(file)) return null;
    if (file === 'duo' && notes.game.luck.duet >= 1 / DUET_ONE_IN) return null;
    const categories = this.#bank.sharing(file).filter(({ id }) => request.from.includes(id));
    const single = categories.filter(({ draw }) => draw === 'file');
    if (single.length) return this.#single(file, rank, single, request);
    // Une suite ou une scène a sa propre place : elle ne se range pas parmi les rares.
    return rank === 'commune' && categories.length ? this.#story(file, categories, request) : null;
  }

  #single(file: string, rank: Line['rarity'], categories: readonly Category[], request: Request): Choice | null {
    const { notes } = this.#memory;
    const onceTonight = rank === 'rare' || request.secret || ONCE_AN_EVENING.includes(file);
    const rota = this.#rota(rank === 'commune' ? file : `${file}/${rank}`,
      () => this.#bank.sharing(file).flatMap(({ id }) => this.#bank.linesOf(id)).filter(({ rarity }) => rarity === rank).map(({ id }) => id));
    const id = rota.next((candidate) => {
      const line = this.#bank.line(candidate)!;
      const before = this.#bank.before(line);
      return categories.some((c) => c.id === line.category) && (!before || rota.wasHeard(before))
        && !(onceTonight && notes.evening.heard.includes(candidate)) && this.#fits([line], request);
    });
    if (id === undefined) return null;
    const line = this.#bank.line(id)!;
    return this.#keep([line], request, rota, id, () => {
      rota.played(id);
      if (!request.secret) notes.sinceRare = rank === 'commune' ? notes.sinceRare + 1 : 0;
      if (rank === 'legendaire' && !request.secret) notes.game.spent.push('legendaire');
      if (onceTonight) notes.evening.heard.push(id);
    });
  }

  #story(file: string, categories: readonly Category[], request: Request): Choice | null {
    const { notes } = this.#memory;
    const rota = this.#rota(file, () => this.#bank.sharing(file).map(({ id }) => id));
    const part = (category: string): readonly Line[] => {
      const lines = this.#bank.linesOf(category);
      if (request.secret || this.#bank.category(category)!.draw === 'scene') return lines;
      if (request.must) return category in notes.suites ? lines.filter(({ conditions }) => conditions.includes(request.must!)) : [];
      return lines.filter(({ suite }) => suite!.order > (notes.suites[category] ?? 0)).slice(0, 1);
    };
    const ready = (id: string) => categories.some((c) => c.id === id) && this.#fits(part(id), request);
    // Une suite commencée se finit avant d'en ouvrir une autre.
    const id = rota.next((candidate) => candidate in notes.suites && ready(candidate)) ?? rota.next(ready);
    if (id === undefined) return null;
    const lines = part(id);
    return this.#keep(lines, request, rota, id, () => {
      const last = lines.at(-1)!;
      if (last === this.#bank.linesOf(id).at(-1)) {
        delete notes.suites[id];
        rota.played(id);
      } else {
        notes.suites[id] = last.suite!.order;
        rota.release(id);
      }
      if (ONCE_A_GAME.includes(file)) notes.game.spent.push(file);
    });
  }

  /** Toutes les phrases doivent convenir, être enregistrées et tenir dans le temps restant. */
  #fits(lines: readonly Line[], { contexts, facts, level, voice, room, must }: Request): boolean {
    let seconds = 0;
    for (const line of lines) {
      const take = line.takes[line.voice ?? voice];
      if (!take || !line.levels.includes(level) || !contexts.some((c) => line.contexts.includes(c))) return false;
      if (must && !line.conditions.includes(must)) return false;
      if (!line.conditions.every((condition) => holds(condition, facts))) return false;
      seconds += take.seconds + BEAT;
    }
    return lines.length > 0 && seconds - BEAT <= room;
  }

  #keep(lines: readonly Line[], { voice }: Request, rota: Rota, id: string, played: () => void): Choice {
    rota.hold(id);
    const { rarity } = lines[0]!;
    this.#held.push(rarity);
    const settle = () => { this.#held.splice(this.#held.indexOf(rarity), 1); };
    const takes = lines.map((line) => line.takes[line.voice ?? voice]!);
    return {
      category: lines[0]!.category, takes,
      last: lines.at(-1) === this.#bank.linesOf(lines[0]!.category).at(-1),
      seconds: takes.reduce((sum, { seconds }) => sum + seconds + BEAT, -BEAT),
      started: () => {
        settle();
        played();
        this.#memory.notes.game.heard.push(...lines.map((line) => line.id));
        this.#memory.save();
      },
      release: () => {
        settle();
        rota.release(id);
      },
    };
  }

  #rota(key: string, ids: () => string[]): Rota {
    let rota = this.#rotas.get(key);
    if (!rota) {
      rota = new Rota(ids(), this.#memory.notes.files[key], this.#random);
      this.#rotas.set(key, rota);
      this.#memory.notes.files[key] = rota.turns;
    }
    return rota;
  }
}
