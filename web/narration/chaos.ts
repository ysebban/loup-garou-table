import type { Voice } from '../../src/narration/narration.lines.ts';
import { storage } from '../shared/storage.ts';
import { Bank, type BankData, LEVELS, type Level } from './chaos/bank.ts';
import { Director } from './chaos/director.ts';
import { Memory } from './chaos/memory.ts';
import type { Seen } from './chaos/moment.ts';
import { ChaosPlayer } from './chaos/player.ts';
import { LISTENING } from './chaos/reactions.ts';
import { Touch } from './chaos/touch.ts';

export { LEVELS, type Level };

const store = storage('localStorage');
const KEY = 'lg.chaos';
let level: Level = LEVELS.find((name) => name === store.get(KEY)) ?? 'modere';
let changed = (_: Level): void => {};

export const chaosLevel = (): Level => level;

/** Un changement coupe la réplique en cours et vaut dès l'étape suivante. */
export function setChaosLevel(value: Level): void {
  level = value;
  store.set(KEY, value);
  changed(value);
}

/** Seul point d'entrée du Chaos pour la tablette. Muet tant que la banque n'est pas là, ou si elle est vide. */
export class Chaos {
  #director: Director | null = null;
  #last: Seen | null = null;
  #hiddenAt = 0;
  /** Réécoutes de cette étape, ou essais de voix au salon. */
  #replays = { turn: 0, count: 0 };
  readonly #touch = new Touch((gesture) => this.#director?.touch(gesture));

  /** `voice` rend null quand il doit se taire. `ready` : au moins une réplique est enregistrée. */
  constructor(voice: () => Voice | null, ready: () => void) {
    changed = (value) => {
      this.stop();
      if (value !== 'desactive') this.#director?.remark({ from: ['intensite'], flags: [`vers:${value}`] });
    };
    void this.#open(voice, ready);
  }

  moment(table: Seen): void {
    const again = !this.#last;
    this.#last = table;
    this.#director?.moment(table);
    // Hors du salon, la tablette qui revient réannonce son étape.
    if (again && table.phase === 'LOBBY') this.#director?.resume();
    this.#listen(table);
  }
  free(turn: number, left: number | null): void { this.#director?.free(turn, left); }
  stop(): void { this.#director?.stop(); }
  /** Une annonce commence. */
  yield(): void { this.#director?.yield(); }
  /** Réglages fermés. */
  resume(): void { this.#director?.resume(); }

  /** Plus de table à l'écran. */
  leave(): void {
    this.#last = null;
    this.#touch.listen(false);
    this.stop();
  }

  hidden(): void {
    this.#hiddenAt = Date.now();
    this.stop();
  }
  shown(): void { this.#director?.back((Date.now() - this.#hiddenAt) / 1000); }

  soundBack(): void { this.#director?.remark({ from: ['son-retabli'] }); }

  /** Réécoute demandée, ou essai de voix au salon. La première est normale, les suivantes se commentent. */
  replayed(turn: number): void {
    if (this.#replays.turn !== turn) this.#replays = { turn, count: 0 };
    if (++this.#replays.count > 1) this.#director?.remark({ from: [this.#last?.phase === 'LOBBY' ? 'essai-voix' : 'reecouter'] });
  }

  /** La nuit, les écouteurs sont retirés, pas ignorés. */
  #listen(table: Seen): void { this.#touch.listen(this.#director !== null && !table.human && LISTENING.includes(table.phase)); }


  async #open(voice: () => Voice | null, ready: () => void): Promise<void> {
    const base = new URL(import.meta.env.BASE_URL, location.href);
    let bank: Bank;
    try {
      const response = await fetch(new URL('chaos.json', base));
      if (!response.ok) return;
      bank = new Bank(await response.json() as BankData);
    } catch { return; } // La partie se joue sans lui.
    if (bank.empty) return;
    this.#director = new Director({ bank, voice, level: chaosLevel, memory: new Memory(store), stage: new ChaosPlayer(base), random: Math.random });
    ready();
    if (this.#last) this.moment(this.#last);
  }
}
