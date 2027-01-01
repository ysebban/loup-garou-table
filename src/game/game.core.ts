import type { LineId } from '../narration/narration.lines.ts';
import { LINES, speak } from '../narration/narration.lines.ts';
import type { Player } from '../player/player.model.ts';
import { type PlayerRepository, idsOf, namesOf } from '../player/player.repository.ts';
import { check } from '../shared/errors.ts';
import type { Act, NightInput, PlayerAction } from './game.messages.ts';
import { type GameConfig, type GameState, type NextStep, type NightEffects, type Phase, REPORT_TITLES, type ReportTitle, type Stage, type Winner } from './game.model.ts';
import { attacked, nightInput, resumeNight, startNight, tickNight } from './game.night.ts';
import { BallotRepository } from './game.repository.ts';
import { deal } from './game.setup.ts';
import { closeVote, openElection, openVote } from './game.vote.ts';
import { RULES } from './rules/registry.ts';
import type { Rule, RuleModule } from './rules/rule.ts';

/** Écrans à rafraîchir après une transition : tous, la seule tablette, ou aucun. */
export type Change = 'all' | 'tablet' | null;

export interface GameDeps {
  config: GameConfig;
  players: PlayerRepository;
  now: () => number;
  random: () => number;
  /** Multiplie toutes les durées. Vaut 1 en jeu, moins dans les tests. */
  pace: number;
  rules?: readonly RuleModule[];
}

/** Une nuit a toujours son résumé : l'écran n'a pas à deviner s'il manque. */
const orNone = (lines: string[]) => (lines.length ? lines : ['Personne n’a agi cette nuit.']);

interface Victory { winner: Winner; story?: string }

const WINNER_TITLES: Record<Winner, string> = {
  village: 'Le village gagne',
  loups: 'La meute gagne',
  amoureux: 'Les amoureux gagnent',
  draw: 'Aucun survivant',
  ange: 'L’Ange gagne',
  'loup-blanc': 'Le Loup blanc gagne',
};
const WINNER_LINES: Record<Winner, LineId> = {
  village: 'village', loups: 'loupsWin', amoureux: 'amoureux', draw: 'draw', ange: 'ange', 'loup-blanc': 'loupBlancWins',
};

/**
 * Arbitre d'une partie. Seules les commandes des joueurs et l'horloge du serveur la font avancer.
 * Il tient les phases, l'horloge et l'ordre de résolution. Les pouvoirs vivent dans `rules/`.
 * Il ne connaît ni le réseau ni les écrans : chaque méthode indique qui doit recevoir une nouvelle vue.
 */
/** Commandes qui répondent à chaque demande du téléphone. */
const ANSWERS: Record<PlayerAction['kind'], readonly Act['kind'][]> = {
  ready: ['ready'], debate: ['ready', 'wait'], vote: ['vote', 'pass'], hunter: ['hunter'],
};

export class Game {
  readonly players: PlayerRepository;
  readonly ballots = new BallotRepository();
  readonly state: GameState;
  readonly #modules: readonly RuleModule[];
  #config: GameConfig;
  #rules: readonly Rule[];
  effects: NightEffects = { bite: null, healed: false, killed: [], deeds: [] };
  readonly now: () => number;
  readonly #random: () => number;
  readonly #pace: number;
  #tabletPresent = false;
  /** Personnes prêtes à voter pendant le débat en cours. C'est une indication : la tablette ouvre le vote. */
  readonly #eager = new Set<string>();

  constructor({ config, players, now, random, pace, rules = RULES }: GameDeps) {
    this.#config = config;
    this.#modules = rules;
    this.players = players;
    this.now = now;
    this.#random = random;
    this.#pace = pace;
    this.state = {
      phase: 'LOBBY', turn: 1, title: 'Le village se rassemble',
      text: config.human ? 'Le MJ garde la tablette. Seuls les joueurs scannent le code.' : 'Scannez le code avec chaque téléphone, y compris celui de la personne qui a créé la table.',
      clips: [], about: [], until: null, remaining: null, night: 0, aside: [], current: null, candidates: [], leaders: [], runoff: false, hunter: null,
      mayor: null, ballot: 'verdict', afterDeaths: 'DEBATE', winner: null, history: [],
    };
    this.#rules = this.#activate();
  }

  get config(): GameConfig { return this.#config; }
  get rules(): readonly Rule[] { return this.#rules; }

  #activate(): Rule[] { return this.#modules.filter(({ active }) => active(this.#config)).map(({ create }) => create(this)); }

  /** Change les effectifs tant que les cartes ne sont pas distribuées. */
  compose(config: GameConfig): void {
    check(this.state.phase === 'LOBBY', 'STARTED', 'Les cartes sont déjà distribuées.');
    check(config.expected >= this.players.size, 'FULL', 'Retirez d’abord un joueur.');
    this.#config = config;
    this.#rules = this.#activate();
  }

  // ---- Horloge et pause

  /** Seule l'absence de la tablette suspend la partie : un téléphone verrouillé ne bloque jamais la table. */
  get paused(): boolean {
    return !this.#tabletPresent && !['NIGHT', 'VOTE', 'ENDED'].includes(this.state.phase);
  }

  /** Secondes restantes à afficher, ou null si l'étape n'est pas chronométrée ou attend quelqu'un. */
  get secondsLeft(): number | null {
    const { until } = this.state;
    return until === null || this.paused ? null : Math.max(0, Math.ceil((until - this.now()) / 1000));
  }

  get expired(): boolean {
    return this.state.until !== null && this.now() >= this.state.until;
  }

  /** Seule la nuit est chronométrée. Le jour, la tablette passe à la suite quand le village est prêt. */
  startTimer(seconds: number): void {
    // Le MJ garde la main, sauf pour la confidentialité de la vision.
    const manual = this.config.human && !(this.state.phase === 'NIGHT' && this.state.current?.stage === 'vision');
    this.state.until = seconds && !manual ? this.now() + seconds * this.#pace * 1000 : null;
    this.state.remaining = null;
  }

  setTabletPresent(present: boolean): void {
    this.#tabletPresent = present;
    this.syncPause();
  }

  /** À appeler après tout changement de présence : gèle ou relance le chronomètre. */
  syncPause(): void {
    const { state } = this;
    if (state.until === null) return;
    if (this.paused) {
      state.remaining ??= Math.max(0, state.until - this.now());
    } else if (state.remaining !== null) {
      state.until = this.now() + state.remaining;
      state.remaining = null;
    }
  }

  tick(): Change {
    if (this.paused || !this.expired) return null;
    return this.#next();
  }

  advance(turn: number, stage: Stage | null): Change {
    const { state } = this;
    check(!this.paused, 'PAUSED', 'En attente de reconnexion.');
    check(this.next !== null || this.config.human, 'FORBIDDEN', 'Commande réservée au MJ.');
    check(turn === state.turn && stage === (state.phase === 'NIGHT' ? state.current?.stage : null),
      'STALE', 'Étape terminée.');
    check(this.next !== null || ['NIGHT', 'BOND'].includes(state.phase), 'FORBIDDEN', 'Attendez les joueurs.');
    return this.#next();
  }

  /** Ce que le bouton de la tablette ouvrira, ou null si l'étape n'attend pas le village. */
  get next(): NextStep | null {
    switch (this.state.phase) {
      case 'LOBBY': return this.players.size === this.config.expected ? 'deal' : null;
      case 'REPORT': return this.#outlook().next;
      case 'DEBATE': return 'verdict';
      case 'TIE': return 'runoff';
      case 'VOTE': return 'close';
      // Un téléphone absent ne retient personne : la table continue sans lui, si elle le décide.
      case 'CARDS': return this.players.all().some((p) => p.connection !== null && !p.ready) ? null : 'continue';
      case 'HUNTER': return (this.playerOf(this.state.hunter)?.connection ?? null) !== null ? null : 'continue';
      default: return null;
    }
  }

  #next(): Change {
    switch (this.state.phase) {
      case 'LOBBY': this.#deal(); return 'all';
      case 'NIGHT': return tickNight(this);
      case 'BOND': resumeNight(this); return 'all';
      case 'VOTE': closeVote(this); return 'all';
      case 'REPORT': this.#settle(); return 'all';
      case 'DEBATE': openVote(this, idsOf(this.players.alive()), false); return 'all';
      case 'TIE': openVote(this, this.state.leaders, true, this.state.ballot); return 'all';
      case 'CARDS': this.#open(); return 'all';
      case 'HUNTER': this.#shoot([]); return 'all';
      default: return null;
    }
  }

  // ---- Étapes

  enter(phase: Phase, title: string, text: string, seconds = 0, clips: LineId[] = [], about: readonly string[] = []): void {
    Object.assign(this.state, { phase, title, text, clips, about });
    this.state.turn++;
    this.#eager.clear();
    this.startTimer(seconds);
    this.syncPause();
  }

  /** La tablette distribue quand toutes les places sont prises, même par un téléphone verrouillé. */
  #deal(): void {
    const players = this.players.all();
    const { hands, aside } = deal(this.config, this.#random);
    players.forEach((player, i) => { player.role = hands[i]!; });
    this.state.aside = aside;
    this.enter('CARDS', 'Les cartes sont distribuées',
      'Consultez votre carte en secret et confirmez sur votre téléphone.', 0, ['cards']);
  }

  /** La partie commence au coucher, sauf si une règle demande d'abord un débat et un vote. */
  #open(): void {
    if (!this.rules.some(({ startsByDay }) => startsByDay)) return startNight(this);
    const clips = ['firstDay', 'debate'] as const;
    this.enter('DEBATE', 'Le débat du village', speak(clips), 0, [...clips]);
  }

  /** Ajoute un moment à l'histoire de la partie. */
  record(text: string, details: readonly string[] = [], named?: readonly string[]): void {
    this.state.history.push({ text, details, ...(named && { named }) });
  }

  /** Note ce qu'un rôle vient de faire. `told` paraît au matin, sans nom. `named` attend la fin de la partie. */
  tell(told: string | null, named: string): void { this.effects.deeds.push({ told, named }); }

  /** Repère d'un événement dans la chronique. */
  stamp(label: string): string { return this.state.night ? `${label} ${this.state.night}` : 'Avant la nuit 1'; }

  /** Ce que cette personne peut faire maintenant depuis son téléphone. */
  actionFor(player: Player): PlayerAction | null {
    const { phase, hunter, candidates } = this.state;
    if (phase === 'HUNTER' && player.id === hunter) return { kind: 'hunter', targets: idsOf(this.players.alive()) };
    if (!player.alive) return null;
    if (phase === 'CARDS' && !player.ready) return { kind: 'ready' };
    if (phase === 'DEBATE' && this.mayVote(player)) return { kind: 'debate', ready: this.isEager(player) };
    if (phase === 'VOTE') {
      if (!this.voters().includes(player)) return null;
      return {
        kind: 'vote',
        targets: candidates.filter((id) => id !== player.id && !this.#voteForbidden(player, id)),
        choice: this.ballots.choiceOf(player.id),
        passed: this.ballots.hasPassed(player.id),
      };
    }
    return null;
  }

  isEager(player: Player): boolean { return this.#eager.has(player.id); }

  /** Aucune règle n'interdit à cette personne d'en éliminer une autre, par un vote ou un pouvoir. */
  mayKill(actor: Player, target: Player): boolean {
    return !this.rules.some((rule) => rule.forbids?.(actor, target));
  }

  /** L'élection du maire n'élimine personne : aucune règle ne la restreint. */
  #voteForbidden(voter: Player, id: string): boolean {
    const target = this.playerOf(id)!;
    return this.state.ballot !== 'election' && !this.mayKill(voter, target);
  }

  act(player: Player, command: Act): Change {
    check(command.turn === this.state.turn && !this.expired, 'STALE', 'Cette étape est terminée.');
    check(!this.paused, 'PAUSED', 'En attente de reconnexion.');
    const action = this.actionFor(player);
    check(action && ANSWERS[action.kind].includes(command.kind), 'FORBIDDEN', 'Action indisponible.');
    if (action.kind === 'debate') {
      if (command.kind === 'ready') this.#eager.add(player.id);
      else this.#eager.delete(player.id);
      return 'all';
    }
    if (command.kind === 'ready' || action.kind === 'ready') {
      player.ready = true;
      if (this.players.all().every((p) => p.ready)) this.#open();
      return 'all';
    }
    const target = 'target' in command ? command.target : null;
    check(target === null || action.targets.includes(target), 'BAD_TARGET', 'Cible interdite.');
    if (action.kind === 'vote') {
      this.ballots.cast(player.id, target);
      if (this.ballots.size === this.voters().length) closeVote(this);
    } else if (target) {
      this.#shoot([target]);
    }
    return 'all';
  }

  /** Dernier tir, ou aucun si le Chasseur n'est pas revenu. */
  #shoot(targets: readonly string[]): void {
    this.state.hunter = null;
    this.casualties(targets, REPORT_TITLES.shot);
  }

  nightInput(input: NightInput, player?: Player): Change {
    return nightInput(this, input, player);
  }

  // ---- Morts et victoire

  attacked(): Player | undefined { return attacked(this); }

  mayVote(player: Player): boolean { return !this.rules.some((rule) => rule.disenfranchises?.(player)); }

  /** Personnes dont le scrutin en cours attend la réponse. */
  voters(): Player[] {
    const { ballot, mayor } = this.state;
    return this.players.alive().filter((p) => (ballot === 'decision' ? p.id === mayor : this.mayVote(p)));
  }

  /** Applique le verdict du village, sauf si une règle épargne la personne condamnée. */
  condemn(id: string): void {
    const player = this.playerOf(id)!;
    for (const rule of this.rules) {
      const pardon = rule.pardons?.(player);
      if (!pardon) continue;
      const text = pardon.text ?? LINES[pardon.line];
      if (!this.mayVote(player) && this.state.mayor === id) this.state.mayor = null;
      this.record(`${this.stamp(REPORT_TITLES.verdict)} · ${text}`);
      return this.enter('REPORT', REPORT_TITLES.verdict, text, 0, [pardon.line]);
    }
    this.casualties([id], REPORT_TITLES.verdict);
  }

  isMuted(player: Player): boolean { return this.rules.some((rule) => rule.mutes?.(player)); }

  /** Cette personne chasse avec la meute. Son camp peut changer sans que sa carte le dise. */
  isWolf(player: Player): boolean { return player.role === 'loup-garou' || this.rules.some((rule) => rule.hunts?.(player)); }

  /** Cette personne ne gagne avec aucun camp. */
  isLoner(player: Player): boolean { return this.rules.some((rule) => rule.loner?.(player)); }

  /** Annonce les morts, y compris celles qu'elles entraînent. La suite se décide à la fin de l'annonce. */
  casualties(initial: readonly string[], label: ReportTitle): void {
    const { state } = this;
    const victims = new Set(initial);
    // Un Set grandit pendant son parcours : les morts entraînées en entraînent d'autres, chacune une seule fois.
    for (const _ of victims) for (const rule of this.rules) for (const id of rule.drags?.(victims) ?? []) victims.add(id);
    // Dans l'ordre des places : celui des pouvoirs dirait qui a tué qui.
    const dead = this.players.alive().filter(({ id }) => victims.has(id));
    for (const player of dead) {
      player.alive = false;
      if (state.mayor === player.id) state.mayor = null;
      for (const rule of this.rules) rule.died?.(player);
    }
    const result = dead.length ? `Hors jeu — ${namesOf(dead)}.` : 'Aucune élimination.';
    for (const rule of this.rules) rule.aftermath?.();
    const { deeds } = this.effects;
    this.effects.deeds = [];
    const names = deeds.map(({ named }) => named);
    if (label === REPORT_TITLES.dawn) this.record(`${this.stamp(label)} · ${result}`, orNone(deeds.flatMap(({ told }) => told ?? [])), orNone(names));
    else this.record(`${this.stamp(label)} · ${result}`, [], names);
    const about = idsOf(dead);
    const clip = !dead.length ? 'safe' : dead.length > 1 ? 'out' : 'outOne';
    if (label === REPORT_TITLES.dusk) return this.enter('REPORT', label, `${LINES.rust} ${result}`, 0, ['rust', clip], about);
    if (label !== REPORT_TITLES.dawn) return this.enter('REPORT', label, result, 0, [clip], about);
    const notices = this.rules.flatMap((rule) => rule.morning?.() ?? []).map(({ line, text = LINES[line] }) => ({ line, text }));
    for (const { text } of notices) this.record(`${this.stamp(label)} · ${text}`);
    this.enter('REPORT', label, [LINES.day, result, ...notices.map(({ text }) => text)].join(' '), 0,
      ['day', clip, ...notices.map(({ line }) => line)], about);
  }

  /** Suite d'un bilan. Le tir du Chasseur et la fin ne sont pas nommés avant d'être annoncés. */
  #outlook(): { next: NextStep; victory?: Victory } {
    const { state } = this;
    const alive = this.players.alive();
    if (state.hunter && alive.length) return { next: 'continue' };
    const victory = this.#victory(alive);
    if (victory) return { next: 'continue', victory };
    if (state.afterDeaths === 'NIGHT' || this.rules.some((rule) => rule.skipsDay?.(alive))) return { next: 'night' };
    return { next: this.config.electMayor && !state.mayor ? 'election' : 'debate' };
  }

  #settle(): void {
    const { next, victory } = this.#outlook();
    if (victory) {
      const { winner, story = '' } = victory;
      this.state.winner = winner;
      this.enter('ENDED', WINNER_TITLES[winner],
        `${story} La partie est terminée. L’histoire raconte tout, nuit après nuit.`.trim(), 0, [WINNER_LINES[winner]]);
    } else if (next === 'continue') this.enter('HUNTER', 'Dernier tir', LINES.hunter, 0, ['hunter']);
    else if (next === 'night') this.#dusk();
    else if (next === 'election') openElection(this);
    else this.debate();
  }

  /** Les morts du soir sont annoncées avant la nuit. Le bilan repasse ensuite par ici. */
  #dusk(): void {
    const due = this.rules.flatMap((rule) => rule.dueAtDusk?.() ?? []);
    if (due.length) this.casualties(due, REPORT_TITLES.dusk);
    else startNight(this);
  }

  /** `result` : issue de l'élection du maire, avec sa prise. */
  debate(result?: { text: string; line: LineId }): void {
    const text = [result?.text, LINES.debate].filter(Boolean).join(' ');
    this.enter('DEBATE', 'Le débat du village', text, 0, [...(result ? [result.line] : []), 'debate'],
      result?.line === 'mayor' ? [this.state.mayor!] : []);
  }

  #victory(alive: readonly Player[]): Victory | null {
    const victories = this.rules.flatMap(({ victory }) => victory ?? []).sort((a, b) => a.rank - b.rank);
    for (const { winner, story } of victories) {
      const found = winner(alive);
      if (found) return { winner: found, ...(story && { story: story() }) };
    }
    return null;
  }

  /** Tirage au sort côté serveur, à chances égales. */
  pick<T>(list: readonly T[]): T | undefined { return list[Math.floor(this.#random() * list.length)]; }

  playerOf(id: string | null): Player | undefined {
    return id === null ? undefined : this.players.get(id);
  }

  partnerOf(player: Player): Player | undefined { return this.#linked('partnerOf', player); }

  modelOf(player: Player): Player | undefined { return this.#linked('modelOf', player); }

  #linked(link: 'partnerOf' | 'modelOf', player: Player): Player | undefined {
    for (const rule of this.rules) {
      const other = rule[link]?.(player);
      if (other) return other;
    }
    return undefined;
  }
}
