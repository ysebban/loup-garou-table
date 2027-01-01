import type { Change } from '../../src/game/game.core.ts';
import type { Personal, TabletTable } from '../../src/game/game.messages.ts';
import { personal, tabletTable } from '../../src/game/game.views.ts';
import { PlayerChannel, TabletChannel } from '../../src/channels.ts';
import { joinRoom, leaveRoom, openRoom, takeTablet } from '../../src/room/room.core.ts';
import type { GameSetup } from '../../src/room/room.messages.ts';
import type { Room } from '../../src/room/room.model.ts';
import { RoomRepository } from '../../src/room/room.repository.ts';
import { GameError } from '../../src/shared/errors.ts';
import { validator } from '../../src/shared/validate.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';

type Night =
  | { kind: 'spoken' | 'wake' | 'hide' }
  | { kind: 'cupidon'; target: number; second: number }
  | { kind: 'voyante' | 'enfant-sauvage' | 'salvateur' | 'loups'; target: number }
  | { kind: 'chien-loup'; camp: 'village' | 'loups' }
  | { kind: 'loup-blanc'; target: number | null }
  | { kind: 'voleur'; card: 0 | 1 | null }
  | { kind: 'renard'; targets: number[] }
  | { kind: 'sorciere'; save: boolean; target: number | null };
type Day = { kind: 'ready' | 'pass' } | { kind: 'vote' | 'hunter'; target: number };

/** Commande jouée sur une table. Les personnes sont désignées par leur rang, `late` périme le tour. */
export type Command =
  | { do: 'tablet' | 'tabletGone' }
  | { do: 'join'; seat: number; name: string }
  | { do: 'back' | 'gone'; seat: number }
  /** `wait` laisse passer un tic d'horloge, `late` seulement du temps : le tic suivant n'a pas encore eu lieu. */
  | { do: 'wait' | 'late'; ms: number }
  /** Bouton du jour sur la tablette. */
  | { do: 'advance'; late: number }
  | { do: 'act'; seat: number; message: Day & { late: number } }
  | { do: 'night'; message: Night & { late: number } };

/** Générateur déterministe (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const toTablet = validator(TabletChannel);
const toPlayer = validator(PlayerChannel);
const TABLET = 1000;

/** Table réelle sans réseau. Chaque écran envoyé passe par le schéma de son audience. */
export class Table {
  time = 1000;
  room: Room;
  /** Réglage disparu depuis les enregistrements : les cartes des morts n'allaient qu'à la tablette, et sur demande. */
  readonly #reveal: boolean | undefined;
  constructor({ reveal, ...setup }: GameSetup & { reveal?: boolean }, seed: number) {
    this.#reveal = reveal;
    const rooms = new RoomRepository();
    this.room = openRoom({ rooms, now: () => this.time, random: seeded(seed), pace: 1 }, setup);
  }

  screens(change: Change): string {
    if (!change) return '';
    const { room } = this;
    const { game, code } = room;
    const lines: string[] = [`clips ${game.state.clips.join(' ')}`];
    if (room.tablet !== null) {
      const view = tabletTable(game, code);
      if (!toTablet.check(view)) throw new Error(`Vue tablette invalide : ${toTablet.paths(view)}`);
      lines.push(`tablet ${this.#normalize(view)}`);
    }
    if (change === 'all') {
      for (const [i, player] of room.players.all().entries()) {
        if (player.connection === null) continue;
        const view = personal(game, code, player);
        if (!toPlayer.check(view)) throw new Error(`Vue joueur invalide : ${toPlayer.paths(view)}`);
        lines.push(`p${i} ${this.#normalize(view)}`);
      }
    }
    return lines.length > 1 ? lines.join('\n') : '';
  }

  run(command: Command): string {
    try {
      const { game } = this.room;
      const { turn } = game.state;
      const change = this.#apply(command);
      // Nuit sur la tablette : les téléphones ne reçoivent que le suivi des appels, ajouté depuis les enregistrements.
      const followed = game.state.phase === 'NIGHT' && game.state.turn === turn && !game.config.phones
        && ['night', 'advance', 'wait'].includes(command.do);
      return this.screens(change && followed ? 'tablet' : change);
    } catch (error) {
      if (!(error instanceof GameError)) throw error;
      return `refus ${error.code} ${error.message}`;
    }
  }

  #apply(command: Command): Change {
    const { room } = this;
    const { game } = room;
    switch (command.do) {
      case 'tablet': takeTablet(room, TABLET, room.tabletKey); return 'all';
      case 'tabletGone': leaveRoom(room, TABLET); return 'all';
      case 'join':
        joinRoom(room, command.seat, { t: 'join', v: PROTOCOL, code: room.code, name: command.name });
        // Les parties enregistrées distribuaient à la dernière arrivée.
        if (game.next === 'deal') game.advance(game.state.turn, null);
        return 'all';
      case 'back': {
        const { token } = this.#seat(command.seat);
        joinRoom(room, command.seat, { t: 'join', v: PROTOCOL, code: room.code, token });
        return 'all';
      }
      case 'gone': leaveRoom(room, command.seat, true); return 'all';
      case 'late': this.time += command.ms; return null;
      case 'wait': this.time += command.ms; return game.tick();
      case 'advance':
        if (room.tablet === null) throw new GameError('NOT_DISPLAY', 'Action réservée à la tablette.');
        return game.advance(game.state.turn - command.late, null);
      case 'act': {
        const player = room.players.byConnection(command.seat);
        if (!player) throw new GameError('NOT_PLAYER', 'Réservé aux téléphones des joueurs.');
        const { late, ...message } = command.message;
        const turn = game.state.turn - late;
        return game.act(player, 'target' in message
          ? { t: 'act', turn, kind: message.kind, target: this.#seat(message.target).id }
          : { t: 'act', turn, kind: message.kind });
      }
      case 'night': {
        if (room.tablet === null) throw new GameError('NOT_DISPLAY', 'Action réservée à la tablette.');
        const { late, ...m } = command.message;
        const head = { t: 'night_input' as const, turn: game.state.turn - late };
        const id = (seat: number) => this.#seat(seat).id;
        switch (m.kind) {
          case 'cupidon': return game.nightInput({ ...head, kind: m.kind, target: id(m.target), second: id(m.second) });
          case 'renard': return game.nightInput({ ...head, kind: m.kind, targets: m.targets.map(id) });
          case 'sorciere': return game.nightInput({ ...head, kind: m.kind, save: m.save, target: m.target === null ? null : id(m.target) });
          case 'chien-loup': return game.nightInput({ ...head, kind: m.kind, camp: m.camp });
          case 'voleur': return game.nightInput({ ...head, kind: m.kind, card: m.card });
          case 'loup-blanc': return game.nightInput({ ...head, kind: m.kind, target: m.target === null ? null : id(m.target) });
          case 'spoken': case 'wake': case 'hide': return game.nightInput({ ...head, kind: m.kind });
          default: return game.nightInput({ ...head, kind: m.kind, target: id(m.target) });
        }
      }
    }
  }

  #seat(index: number) { return this.room.players.all()[index]!; }
  #normalize(view: TabletTable | Personal): string {
    const reveal = this.#reveal;
    const past = view.t === 'table' ? { ...view, reveal, revealed: reveal && 'revealed' in view ? view.revealed : null }
      : { ...view, table: 'role' in view ? { ...view.table, reveal, revealed: null } : view.table };
    return normalize(past, this.room.code, this.room.players.all().map((p) => p.id));
  }
}

/** JSON stable : code et identifiants remplacés, options absentes de la partie traitées comme si l'écran les ignorait. */
export function normalize(message: unknown, code: string, ids: readonly string[]): string {
  let json = JSON.stringify(message, (key, value) => {
    if (['human', 'electMayor', 'sleepwalking', 'muted', 'voteless', 'turned'].includes(key) && value === false) return undefined;
    if (key === 'ballot' && value === 'verdict') return undefined;
    if (value === null || key === 'wolves' || key === 'roles') return undefined;
    if (key === 'revealed' && !value?.length) return undefined;
    if (key === 'passed' && value === false) return undefined;
    // Les détails de l'histoire datent d'après les enregistrements.
    if (key === 'history') return value.map(({ text }: { text: string }) => text);
    // Suivi ajouté depuis les enregistrements : il ne change aucune étape.
    if (key === 'runoff' || key === 'pack') return undefined;
    if (key === 'calls' || key === 'notes' || key === 'pending' || (key === 'action' && value.kind === 'debate')) return undefined;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (value.phase === 'DEBATE') value = { ...value, ready: undefined };
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
    }
    return value;
  }).replaceAll(`"${code}"`, '"CODE"');
  ids.forEach((id, i) => { json = json.replaceAll(id, `#${i}`); });
  return json;
}
