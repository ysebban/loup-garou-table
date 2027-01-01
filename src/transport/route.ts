import type { Change } from '../game/game.core.ts';
import type { Player } from '../player/player.model.ts';
import type { Room } from '../room/room.model.ts';
import { type ErrorCode, check } from '../shared/errors.ts';
import type { Static, TSchema } from '../shared/schema.ts';
import { validator } from '../shared/validate.ts';
import type { Connection } from './connection.ts';

type Result = Change | Promise<Change>;

/** Commande acceptée sur un WebSocket. `run` reçoit un message brut et refuse tout ce qui sort du contrat. */
export interface Route {
  readonly type: string;
  /** Vrai pour les commandes qui lient la connexion : elles portent la version du protocole. */
  readonly opens: boolean;
  run(message: unknown, connection: Connection): Result;
}

function route<S extends TSchema>(
  type: string, opens: boolean, schema: S, handle: (message: Static<S>, connection: Connection) => Result,
): Route {
  const contract = validator(schema);
  return {
    type, opens,
    run(message, connection) {
      if (contract.check(message)) return handle(message, connection);
      const paths = contract.paths(message);
      const code: ErrorCode = paths.some((p) => p.startsWith('/config')) ? 'BAD_CONFIG' : 'BAD_MESSAGE';
      check(false, code, code === 'BAD_CONFIG' ? 'Réglages de partie invalides.' : 'Message invalide.');
    },
  };
}

function bound(connection: Connection): Room {
  check(connection.room, 'NOT_BOUND', 'Rejoins une partie.');
  return connection.room;
}

/** Première commande d'une connexion encore libre. */
export const openingRoute = <S extends TSchema>(
  type: string, schema: S, handle: (message: Static<S>, connection: Connection) => Result,
) => route(type, true, schema, (message, connection) => {
  // Un téléphone qui attend sa place peut seulement la redemander.
  check(!connection.room && (!connection.waiting || type === 'join'), 'ALREADY_BOUND', 'Connexion déjà liée.');
  return handle(message, connection);
});

/** Commande réservée à la tablette active de la table. */
export const tabletRoute = <S extends TSchema>(
  type: string, schema: S, handle: (message: Static<S>, room: Room, connection: Connection) => Result,
) => route(type, false, schema, (message, connection) => {
  const room = bound(connection);
  check(room.tablet === connection.id, 'NOT_DISPLAY', 'Action réservée à la tablette.');
  return handle(message, room, connection);
});

/** Saisie de nuit : la tablette, ou les téléphones si la table a choisi d'y jouer. */
export const nightRoute = <S extends TSchema>(
  type: string, schema: S, handle: (message: Static<S>, room: Room, player?: Player) => Result,
) => route(type, false, schema, (message, connection) => {
  const room = bound(connection);
  const player = room.players.byConnection(connection.id);
  check(player ? room.game.config.phones : room.tablet === connection.id, 'NOT_DISPLAY', 'Action réservée à la tablette.');
  return handle(message, room, player);
});

/** Commande réservée au téléphone d'un joueur assis. */
export const playerRoute = <S extends TSchema>(
  type: string, schema: S, handle: (message: Static<S>, room: Room, player: Player) => Result,
) => route(type, false, schema, (message, connection) => {
  const room = bound(connection);
  const player = room.players.byConnection(connection.id);
  check(player, 'NOT_PLAYER', 'Réservé aux téléphones des joueurs.');
  return handle(message, room, player);
});
