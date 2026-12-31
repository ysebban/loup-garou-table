import type { Settings } from './bank.ts';
import type { Gesture, Spot } from './gestures.ts';
import type { Memory } from './memory.ts';
import type { Seen } from './moment.ts';
import { Mood, SULK_MS } from './mood.ts';
import type { Choice } from './picker.ts';
import { shuffle } from './rota.ts';
import { SECRETS, type Secret, Secrets } from './secrets.ts';

export interface Reply {
  readonly from: readonly string[];
  readonly flags?: readonly string[];
  /** Seules les répliques qui portent cette condition conviennent. */
  readonly must?: string;
  /** Passe hors tour, avec toutes les phrases d'un coup. */
  readonly secret?: boolean;
}

/** Ce que les réactions peuvent demander à la régie. */
export interface Desk {
  readonly table: Seen;
  readonly settings: Settings;
  readonly memory: Memory;
  readonly random: () => number;
  /** Une intervention du calendrier est en cours, et non une réponse à un geste. */
  readonly joking: boolean;
  readonly busy: boolean;
  /** Heure de la fin du dernier son. */
  readonly quietSince: number;
  say(reply: Reply): Choice | null;
  cut(): void;
  /** Recommence la suite de cette file à son début. */
  rewind(file: string): void;
}

/** Étapes où la tablette répond. La nuit, au vote et pendant la reconnaissance des amoureux, elle n'écoute même pas. */
export const LISTENING: readonly string[] = ['LOBBY', 'CARDS', 'REPORT', 'HUNTER', 'DEBATE', 'ENDED'];

const RUSHES = ['rafale-conseil', 'rafale-negociation', 'rafale-proces', 'rafale-medecin', 'rafale-sagesse', 'rafale-ridicule', 'rafale-musique', 'rafale-comptable'];
const HOLDINGS = ['appui-doigt', 'appui-sonnette', 'appui-pouls'];
/** Zones qui racontent une histoire quand on insiste, avec leurs répliques à l'unité. */
const STORIES: Record<string, readonly string[]> = { lune: ['lune-libre'], loup: ['loup-libre'], fenetres: ['fenetres-libre'], cloche: ['cloche'], pont: ['pont'] };
const SCENERY = ['lune', 'loup', 'fenetres', 'cloche', 'pont', 'eglise', 'maisons', 'riviere', 'foret', 'ciel', 'lanterne',
  'urne', 'puits', 'chien', 'corbeaux'];
const PLAIN = ['tape-simple'];
const REST_MS = 1200;
const TURN_REST_MS = 30_000;
const INSIST_MS = 10_000;
const REHAB_MS = 10 * 60 * 1000;

/** Répond aux gestes du jour : le décor, l'humeur, les secrets. */
export class Reactions {
  readonly #desk: Desk;
  readonly #mood = new Mood();
  readonly #secrets = new Secrets();
  /** Dernier contact et dernière réponse de chaque endroit. */
  readonly #touched = new Map<string, number>();
  readonly #answered = new Map<string, number>();
  #houses: number[] = [];
  #turnedAt = -Infinity;
  #debate = { turn: 0, replies: 0 };
  #hammered = false;
  #holdLines = 0;
  #timers: ReturnType<typeof setTimeout>[] = [];
  #rehab: ReturnType<typeof setTimeout> | undefined;
  lastTouch = -Infinity;

  constructor(desk: Desk) { this.#desk = desk; }

  on(gesture: Gesture): void {
    const now = Date.now();
    this.lastTouch = now;
    clearTimeout(this.#rehab);
    if (this.#hammered) this.#rehab = setTimeout(() => { this.#hammered = false; this.#secret('rehab'); }, REHAB_MS);
    switch (gesture.kind) {
      case 'tap': return this.#tap(gesture, now);
      case 'hold': return this.#hold(gesture, now);
      case 'release': return this.#release();
      case 'stroke': return this.#stroke(now);
      case 'turn':
        if (now - this.#turnedAt < TURN_REST_MS) return;
        this.#turnedAt = now;
        return void this.#reply({ from: ['rotation'] }, now);
      case 'pinch': return void this.#reply({ from: ['doigts-multiples'], flags: ['pincement'], must: 'pincement' }, now);
      case 'hand': return void this.#reply({ from: ['doigts-multiples'] }, now);
    }
  }

  #tap({ spot, held, x }: Extract<Gesture, { kind: 'tap' }>, now: number): void {
    const { zone } = spot;
    const secret = this.#secrets.tap(now, held, x, spot, this.#desk.memory.notes.evening);
    const temper = this.#mood.tap(now, zone !== null && zone in STORIES);
    if (temper === 'hammered') this.#hammered = true;
    if (secret && this.#secret(secret)) return;
    if (this.#mood.sulking(now)) return;
    if (this.#desk.joking) {
      this.#desk.cut();
      // Une fois sur trois, il reste muet, vexé.
      if (this.#desk.random() < 2 / 3) this.#reply({ from: ['interruption'] }, now, true);
      return;
    }
    if (temper === 'hammered') return void this.#reply({ from: ['martelage'] }, now);
    if (temper === 'provoked') return this.#rush(now);
    const from = this.#answers(spot, now);
    const choice = this.#reply({ from, flags: this.#cardFlags(spot) }, now);
    if (choice) this.#answered.set(choice.category, now);
  }

  /** Une phrase de plus dans la progression en cours. À la deuxième progression finie, il boude. */
  #rush(now: number): void {
    if (!this.#mood.fedUp) {
      if (this.#reply({ from: RUSHES }, now)?.last) this.#mood.finished();
      return;
    }
    if (!this.#reply({ from: ['bouderie'] }, now)) return;
    this.#mood.sulk(now);
    this.#timers = [
      setTimeout(() => { this.#reply({ from: ['bouderie'], flags: ['relance_bouderie'], must: 'relance_bouderie' }, Date.now(), true); }, SULK_MS / 2),
      setTimeout(() => this.#reconcile(), SULK_MS),
    ];
  }

  #reconcile(): void {
    for (const timer of this.#timers) clearTimeout(timer);
    this.#timers = [];
    this.#mood.reconcile();
    this.#reply({ from: ['reconciliation'] }, Date.now(), true);
  }

  #stroke(now: number): void {
    const sulking = this.#mood.sulking(now);
    const calmed = this.#mood.stroke(now);
    if (!sulking) return void (calmed || this.#reply({ from: ['caresse'] }, now));
    if (!this.#secret('sorry')) return this.#reconcile();
    for (const timer of this.#timers) clearTimeout(timer);
    this.#timers = [];
  }

  #hold({ seconds, spot }: Extract<Gesture, { kind: 'hold' }>, now: number): void {
    if (seconds === 13) {
      if (spot.zone === 'lune') this.#secret('moon');
      return;
    }
    if (this.#mood.sulking(now)) return;
    if (seconds === 2) this.#holdLines = 0;
    if (this.#reply({ from: HOLDINGS }, now, true)) this.#holdLines++;
  }

  #release(): void {
    if (this.#holdLines >= 2) this.#reply({ from: HOLDINGS, flags: ['au_relachement'], must: 'au_relachement' }, Date.now(), true);
    this.#desk.rewind('appui-long');
    this.#holdLines = 0;
  }

  #secret(secret: Secret): boolean {
    const [category, flag] = SECRETS[secret];
    const { evening } = this.#desk.memory.notes;
    if (evening.found.includes(secret)) return false;
    if (this.#desk.busy) this.#desk.cut();
    if (!this.#desk.say({ from: [category], flags: [flag], secret: true })) return false;
    evening.found.push(secret);
    this.#desk.memory.save();
    return true;
  }

  /** Une réponse, si les temps de repos le permettent. Rien n'est jamais mis en attente. */
  #reply(reply: Reply, now: number, rested = false): Choice | null {
    const { busy, quietSince, settings, table } = this.#desk;
    if (busy) return null;
    const debate = table.phase === 'DEBATE';
    if (!rested && now - quietSince < (debate ? settings.rest * 1000 : REST_MS)) return null;
    if (debate) {
      if (this.#debate.turn !== table.turn) this.#debate = { turn: table.turn, replies: 0 };
      if (this.#debate.replies >= settings.reactions) return null;
    }
    const choice = this.#desk.say(reply);
    if (choice && debate) this.#debate.replies++;
    return choice;
  }

  #answers({ zone, element, card }: Spot, now: number): readonly string[] {
    const { random, table, settings } = this.#desk;
    if (card !== undefined) return [...shuffle(['carte-role', 'carte-generique'], random), ...PLAIN];
    if (element) return [element, ...PLAIN];
    if (!zone || !SCENERY.includes(zone)) {
      if (table.phase === 'ENDED' && random() < 1 / 4) return ['finale-image', ...PLAIN];
      return zone || random() < 3 / 4 ? PLAIN : ['vide', ...PLAIN];
    }
    const insisting = now - (this.#touched.get(zone) ?? -Infinity) < INSIST_MS;
    this.#touched.set(zone, now);
    if (zone === 'maisons') {
      this.#houses = [...this.#houses, now].filter((at) => now - at < 2000);
      if (this.#houses.length >= 3) {
        this.#houses = [];
        return ['reveil-voisin', 'maisons'];
      }
    }
    if (zone in STORIES && insisting) return [zone, ...PLAIN];
    const single = STORIES[zone] ?? [zone];
    // Le même coin du décor se repose. Une histoire suivie, elle, continue.
    const tired = now - (this.#answered.get(single[0]!) ?? -Infinity) < settings.rest * 2500 && STORIES[zone]?.[0] !== zone;
    return tired ? PLAIN : [...single, ...PLAIN];
  }

  #cardFlags({ card }: Spot): readonly string[] {
    const { table } = this.#desk;
    if (table.phase === 'ENDED') return ['carte_publique', ...this.#role(card)];
    return card === undefined ? [] : ['carte_publique', ...this.#role(card)];
  }

  #role(card: number | undefined): readonly string[] {
    const { table } = this.#desk;
    const role = card !== undefined && 'revealed' in table ? table.revealed[card]?.role : undefined;
    return role ? [`carte:${role}`] : [];
  }
}
