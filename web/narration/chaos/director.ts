import type { Voice } from '../../../src/narration/narration.lines.ts';
import type { Bank, Level, Loud, Take } from './bank.ts';
import type { Memory } from './memory.ts';
import { type Facts, type Moment, type Seen, Watch, plain } from './moment.ts';
import { type Choice, Picker, type Request } from './picker.ts';
import { type Cue, isDawn, night, plan } from './plan.ts';
import type { Gesture } from './gestures.ts';
import { LISTENING, Reactions, type Reply } from './reactions.ts';

/** Le lecteur de sons. Il charge à l'avance et ne joue qu'une chose à la fois. */
export interface Stage {
  readonly busy: boolean;
  /** Heure de la fin du dernier son. */
  readonly quietSince: number;
  load(takes: readonly Take[]): void;
  /** `started` : le son est parti. Sinon, rien n'a été entendu. */
  play(takes: readonly Take[], started: () => void, silent: () => void): void;
  stop(): void;
}

export interface DirectorDeps {
  bank: Bank;
  memory: Memory;
  stage: Stage;
  random: () => number;
  /** Voix à utiliser, ou null quand le Chaos doit se taire. */
  voice: () => Voice | null;
  level: () => Level;
}

/** Marge avant l'étape suivante, en secondes. */
const MARGIN = 0.8;
/** Sans contact depuis ce temps, en millisecondes, la table est calme. */
const IDLE_MS = 30_000;
/** Au-delà, en secondes, revenir sur la page se remarque. */
const AWAY = 180;

/**
 * Décide quand le Chaos parle, d'après la seule vue publique et, le jour, les gestes. Il n'envoie rien au serveur
 * et s'efface devant le narrateur. Une étape parle au plus tôt quand `free` annonce que la voix officielle a fini.
 */
export class Director {
  readonly #deps: DirectorDeps;
  readonly #picker: Picker;
  readonly #watch = new Watch();
  #moment: Moment | null = null;
  #cues: Cue[] = [];
  #opened = false;
  /** Heure à laquelle la voix officielle a fini pour la première fois dans cette étape. */
  #began: number | null = null;
  /** Nuit dont l'aube a déjà été commentée. */
  #commented = 0;
  /** La voix officielle a fini : le Chaos a la parole jusqu'à `#until`. */
  #floor = false;
  #until = Infinity;
  #joking = false;
  /** À dire dès que la parole revient : un réglage changé, une réécoute de trop. */
  #remark: Reply | null = null;
  readonly #reactions: Reactions;
  readonly #waiting = new Map<ReturnType<typeof setTimeout>, Choice>();

  constructor(deps: DirectorDeps) {
    this.#deps = deps;
    this.#picker = new Picker(deps.bank, deps.memory, deps.random);
    const director = this;
    this.#reactions = new Reactions({
      memory: deps.memory, random: deps.random,
      get table() { return director.#moment!.table; },
      get settings() { return deps.bank.settings[director.#loud() ?? 'modere']; },
      get joking() { return deps.stage.busy && director.#joking; },
      get busy() { return deps.stage.busy; },
      get quietSince() { return deps.stage.quietSince; },
      say: (reply) => this.#answer(reply),
      cut: () => deps.stage.stop(),
      rewind: (file) => this.#picker.rewind(file),
    });
  }

  /** À chaque nouvelle vue. Une nouvelle étape coupe le son en cours. */
  moment(table: Seen): void {
    const { memory, random } = this.#deps;
    const last = this.#moment?.table;
    const same = last?.turn === table.turn && last.code === table.code;
    const moment = this.#watch.see(table);
    memory.table(table.code, Date.now(), random);
    if (table.phase === 'ENDED') memory.ended(table.code, table.winner);
    if (table.paused) this.stop();
    if (same) {
      // La nuit, une vue de plus veut dire que quelqu'un agit : le Chaos garde celle du début de l'appel.
      if (table.phase === 'NIGHT') return;
      this.#moment = { ...this.#moment!, table };
      if (moment.flags.has('evenement:arrivee')) this.#arrival(moment);
      return;
    }
    this.yield();
    this.#moment = moment;
    this.#opened = false;
    this.#began = null;
    this.#remark = null;
    if (table.night < this.#commented) this.#commented = 0;
    const level = this.#loud();
    this.#cues = level ? plan(moment, this.#deps.bank.settings[level], this.#commented === table.night, random) : [];
    this.#prepare();
    // Le salon n'a pas d'annonce à attendre.
    if (table.phase === 'LOBBY') this.free(table.turn, null);
  }

  /** L'annonce est finie. `left` : secondes avant l'étape suivante, ou null si rien ne presse. */
  free(turn: number, left: number | null): void {
    const { bank, random } = this.#deps;
    this.stop();
    const moment = this.#moment;
    const level = this.#loud();
    if (!moment || moment.table.turn !== turn) return;
    this.#floor = true;
    this.#until = left === null ? Infinity : Date.now() + left * 1000;
    if (!level || !this.#deps.voice()) return;
    if (moment.table.phase === 'NIGHT' && !this.#cues.length) {
      if (this.#opened) return;
      this.#opened = true;
      night(moment, bank.settings[level], MARGIN, random, ({ at, ...slot }) => {
        const choice = this.#choose(moment, slot);
        if (choice) this.#schedule(at, choice);
        return choice && choice.seconds;
      });
      return;
    }
    const remark = this.#remark;
    this.#remark = null;
    if (remark && LISTENING.includes(moment.table.phase)) {
      const said = this.#pick(moment, remark, (left ?? Infinity) - 0.4 - MARGIN);
      if (said) {
        this.#opened = true;
        this.#schedule(0.4, said);
      }
    }
    // Une réécoute ou un retour sur la page reprend le fil de l'étape, sans redire ce qui est passé.
    this.#began ??= Date.now();
    const elapsed = (Date.now() - this.#began) / 1000;
    const due = this.#cues.filter(({ opening }) => !opening || !this.#opened)
      .map((cue) => ({ cue, at: cue.opening ? cue.at : cue.at - elapsed })).filter(({ at }) => at > 0).sort((a, b) => a.at - b.at);
    for (const [i, { cue, at }] of due.entries()) {
      const end = Math.min(left ?? Infinity, due[i + 1]?.at ?? Infinity);
      const choice = this.#choose(moment, { ...cue, room: end - at - MARGIN });
      if (choice) this.#schedule(at, choice, cue.idle);
    }
    this.#opened = true;
  }

  /** Le narrateur prend la parole. */
  yield(): void {
    this.#floor = false;
    this.stop();
  }

  /** Après une interruption : page de retour, réglages fermés. La nuit garde son silence jusqu'à l'appel suivant. */
  resume(): void {
    const moment = this.#moment;
    if (!moment || !this.#floor || moment.table.phase === 'NIGHT') return;
    const left = (this.#until - Date.now()) / 1000;
    this.free(moment.table.turn, left === Infinity ? null : left);
  }

  /** Remarque sur un réglage ou une réécoute, dite quand la parole revient. */
  remark(reply: Reply): void { this.#remark = reply; }

  /** Page retrouvée après `seconds` secondes. */
  back(seconds: number): void {
    if (seconds >= AWAY) this.remark({ from: ['retour-absence'] });
    this.resume();
  }

  /** Geste de jour. L'écran n'écoute pas la nuit, et cette garde le redit. */
  touch(gesture: Gesture): void {
    if (this.#open()) this.#reactions.on(gesture);
  }

  /** Silence immédiat. Ce qui n'a pas été dit retrouve sa place. */
  stop(): void {
    for (const [timer, choice] of this.#waiting) {
      clearTimeout(timer);
      choice.release();
    }
    this.#waiting.clear();
    this.#deps.stage.stop();
  }

  #open(): boolean {
    const table = this.#moment?.table;
    return !!table && LISTENING.includes(table.phase) && this.#floor && !table.paused && !!this.#loud() && !!this.#deps.voice();
  }

  #answer(reply: Reply): Choice | null {
    if (!this.#open()) return null;
    const choice = this.#pick(this.#moment!, reply, (this.#until - Date.now()) / 1000 - MARGIN);
    if (choice) this.#say(choice, false);
    return choice;
  }

  #pick(moment: Moment, { flags = [], ...reply }: Reply, room: number): Choice | null {
    return this.#choose({ ...moment, flags: new Set([...moment.flags, ...flags]) }, { ...reply, contexts: [moment.table.phase], room });
  }

  #loud(): Loud | null {
    const level = this.#deps.level();
    return level === 'desactive' ? null : level;
  }

  #arrival(moment: Moment): void {
    const level = this.#loud();
    if (!level || !this.#open() || this.#deps.stage.busy || this.#deps.random() >= this.#deps.bank.settings[level].event) return;
    const choice = this.#choose(moment, { from: ['salon-arrivee'], contexts: ['LOBBY'], room: Infinity });
    if (choice) this.#say(choice);
  }

  /** Charge pendant l'annonce les répliques qui passeraient juste après. */
  #prepare(): void {
    const moment = this.#moment!;
    for (const cue of this.#cues) {
      if (!cue.opening) continue;
      const choice = this.#choose(moment, { ...cue, room: Infinity });
      choice?.release();
    }
  }

  #choose(moment: Moment, wanted: Pick<Request, 'from' | 'contexts' | 'room' | 'must' | 'secret'>): Choice | null {
    const voice = this.#deps.voice();
    const level = this.#loud();
    if (!voice || !level) return null;
    const choice = this.#picker.choose({ ...wanted, voice, level, facts: this.#facts(moment) });
    if (choice) this.#deps.stage.load(choice.takes);
    return choice;
  }

  #facts({ table, flags }: Moment): Facts {
    const { game, evening } = this.#deps.memory.notes;
    const over = table.phase === 'ENDED';
    const now = new Date();
    const more = new Set([...flags, 'deux_voix']);
    if (evening.games) more.add('evenement:revanche');
    if (evening.returning && !evening.games) more.add('retour_autre_jour');
    if (table.phase === 'CARDS') more.add('delai:25s');
    if (now.getDay() === 0 && now.getHours() >= 20) more.add('dimanche_soir');
    if (evening.streak >= 3) more.add(`serie_${evening.winner}:3`);
    return {
      flags: more,
      numbers: {
        nuit: table.night, joueurs: Math.max(table.expected, table.players.length), heure: now.getHours(),
        parties: evening.games + (over ? 0 : 1),
      },
      names: new Set(table.players.map(({ name }) => plain(name))),
      heard: (id) => game.heard.includes(id),
    };
  }

  #schedule(at: number, choice: Choice, idle = false): void {
    const timer = setTimeout(() => {
      this.#waiting.delete(timer);
      // Une seule voix à la fois : ce qui tombe pendant une autre réplique attend une autre occasion.
      if (this.#deps.stage.busy || (idle && Date.now() - this.#reactions.lastTouch < IDLE_MS)) choice.release();
      else this.#say(choice);
    }, at * 1000);
    this.#waiting.set(timer, choice);
  }

  #say(choice: Choice, joking = true): void {
    this.#joking = joking;
    this.#deps.stage.play(choice.takes, () => {
      choice.started();
      if (isDawn(choice.category)) this.#commented = this.#moment!.table.night;
    }, choice.release);
  }
}
