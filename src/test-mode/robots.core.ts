import type { Change } from '../game/game.core.ts';
import type { NightInput, NightPanel } from '../game/game.messages.ts';
import { calledNow, nightPanel, phonePanel } from '../game/game.night.ts';
import { takeSeat } from '../player/player.core.ts';
import type { Player } from '../player/player.model.ts';
import type { Room } from '../room/room.model.ts';
import { check } from '../shared/errors.ts';
import { randomId } from '../shared/random.ts';

/** Une réponse à la fois, assez lente pour suivre la partie à l'écran. */
const PAUSE_MS = 1200;

type Acting = Extract<NightPanel, { stage: 'acting' }>;

/**
 * Joueurs fictifs d'une table de test. Chacun répond au hasard parmi ce que le jeu lui propose.
 * Un robot dont on ouvre l'écran laisse jouer à sa place jusqu'à ce qu'on le rende, même si cet écran perd sa connexion.
 * De même si un vrai téléphone a repris sa place avec l'accord de la tablette.
 */
export class Robots {
  readonly #random: () => number;
  readonly #tokens = new WeakMap<Player, string>();
  readonly #next = new WeakMap<Room, number>();
  readonly #held = new WeakSet<Player>();

  constructor(random: () => number) { this.#random = random; }

  of(room: Room): Player[] {
    return room.players.all().filter((player) => this.#tokens.get(player) === player.token);
  }

  isHeld(robot: Player): boolean { return this.#held.has(robot); }

  /** Prend ou rend les commandes d'un robot. Rendu, il ferme à son ancien écran : la connexion à couper est renvoyée. */
  hold(room: Room, id: string, held: boolean): number | null {
    const robot = this.of(room).find((player) => player.id === id);
    check(robot, 'BAD_PLAYER', 'Robot inconnu.');
    if (held) {
      this.#held.add(robot);
      return null;
    }
    const { connection } = robot;
    this.#held.delete(robot);
    robot.token = randomId(24);
    this.#tokens.set(robot, robot.token);
    robot.connection = null;
    return connection;
  }

  /** Assoit des robots sur toutes les places encore libres. */
  fill(room: Room): void {
    const { players, game } = room;
    check(game.state.phase === 'LOBBY', 'STARTED', 'La partie est déjà lancée.');
    for (let rank = 1; players.size < game.config.expected; rank++) {
      if (players.byName(`Robot ${rank}`)) continue;
      const robot = takeSeat(players, `Robot ${rank}`, game.config.expected);
      robot.online = true;
      this.#tokens.set(robot, robot.token);
    }
  }

  /** Au plus une réponse, puis une pause. */
  play(room: Room): Change {
    const { game } = room;
    const robots = this.of(room).filter((robot) => !this.#held.has(robot));
    const back = robots.filter((robot) => !robot.online);
    for (const robot of back) robot.online = true;
    if (back.length) return 'all';
    if (!robots.length || game.paused || game.expired || game.now() < (this.#next.get(room) ?? 0)) return null;
    const change = game.state.phase === 'NIGHT' ? this.#night(room, robots) : this.#day(room, robots);
    if (change) this.#next.set(room, game.now() + PAUSE_MS);
    return change;
  }

  #day({ game }: Room, robots: readonly Player[]): Change {
    for (const robot of robots) {
      const action = game.actionFor(robot);
      if (!action || (action.kind === 'vote' && (action.choice || action.passed)) || (action.kind === 'debate' && action.ready)) continue;
      const act = { t: 'act', turn: game.state.turn } as const;
      if (action.kind === 'ready' || action.kind === 'debate') return game.act(robot, { ...act, kind: 'ready' });
      const target = this.#one(action.targets);
      if (target) return game.act(robot, { ...act, kind: action.kind, target });
      if (action.kind === 'vote') return game.act(robot, { ...act, kind: 'pass' });
    }
    return null;
  }

  /** Sur la tablette, les robots ne répondent que si aucune vraie personne n'est appelée avec eux. */
  #night({ game }: Room, robots: readonly Player[]): Change {
    if (game.config.human) return null;
    const called = calledNow(game);
    const { phones } = game.config;
    if (!phones && !(called.length && called.every((player) => robots.includes(player)))) return null;
    for (const robot of phones ? called.filter((player) => robots.includes(player)) : [undefined]) {
      const panel = robot ? phonePanel(game, robot) : nightPanel(game);
      const head = { t: 'night_input', turn: game.state.turn } as const;
      if (panel?.stage === 'waiting') return game.nightInput({ ...head, kind: 'wake' }, robot);
      if (panel?.stage === 'vision') return game.nightInput({ ...head, kind: 'hide' }, robot);
      const input = panel?.stage === 'acting' ? this.#answer(panel, game.state.turn) : null;
      if (input) return game.nightInput(input, robot);
    }
    return null;
  }

  #answer(panel: Acting, turn: number): NightInput | null {
    if (panel.kind === 'loups' && panel.choice) return null;
    const head = { t: 'night_input', turn } as const;
    const target = this.#one(panel.targets);
    switch (panel.kind) {
      case 'chien-loup': return { ...head, kind: panel.kind, camp: this.#random() < 0.5 ? 'village' : 'loups' };
      case 'voleur': {
        const wolf = panel.cards.findIndex((role) => role === 'loup-garou' || role === 'loup-blanc');
        return { ...head, kind: panel.kind, card: panel.must ? wolf as 0 | 1 : this.#one([0, 1, null] as const) ?? null };
      }
      case 'loup-blanc': return { ...head, kind: panel.kind, target: target ?? null };
      case 'sorciere': {
        const save = panel.life && this.#random() < 0.5;
        return { ...head, kind: panel.kind, save, target: !save && this.#random() < 0.3 ? target ?? null : null };
      }
      case 'renard': return { ...head, kind: panel.kind, targets: this.#some(panel.targets, 3) };
      case 'cupidon': {
        const [first, second] = this.#some(panel.targets, 2);
        return first && second ? { ...head, kind: panel.kind, target: first, second } : null;
      }
      default: return target ? { ...head, kind: panel.kind, target } : null;
    }
  }

  #one<T>(list: readonly T[]): T | undefined { return list[Math.floor(this.#random() * list.length)]; }

  #some(list: readonly string[], count: number): string[] {
    const left = [...list];
    return Array.from({ length: Math.min(count, left.length) }, () => left.splice(Math.floor(this.#random() * left.length), 1)[0]!);
  }
}
