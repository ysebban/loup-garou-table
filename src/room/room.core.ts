import { timingSafeEqual } from 'node:crypto';
import { Game } from '../game/game.core.ts';
import { configure } from '../game/game.setup.ts';
import { connect, disconnect, reclaimSeat, takeSeat } from '../player/player.core.ts';
import type { Player } from '../player/player.model.ts';
import type { Join } from '../player/player.messages.ts';
import { PlayerRepository } from '../player/player.repository.ts';
import { check } from '../shared/errors.ts';
import { randomId, roomCode } from '../shared/random.ts';
import type { GameSetup } from './room.messages.ts';
import type { Room } from './room.model.ts';
import type { RoomRepository } from './room.repository.ts';

export const MAX_ROOMS = 100;

export interface RoomDeps {
  rooms: RoomRepository;
  now: () => number;
  random: () => number;
  pace: number;
}

export function openRoom({ rooms, now, random, pace }: RoomDeps, setup: GameSetup): Room {
  check(rooms.size < MAX_ROOMS, 'FULL', 'Serveur complet. Réessayez plus tard.');
  const config = configure(setup);
  let code = roomCode();
  while (rooms.has(code)) code = roomCode();
  const players = new PlayerRepository();
  const room: Room = {
    code, players, tabletKey: randomId(24), tablet: null, emptySince: now(),
    game: new Game({ config, players, now, random, pace }),
  };
  rooms.add(room);
  return room;
}

export function findRoom(rooms: RoomRepository, code: string): Room {
  const room = rooms.find(code);
  check(room, 'NO_GAME', 'Partie introuvable. Elle est terminée depuis longtemps ou le serveur a redémarré.');
  return room;
}

/** Lie la tablette d'origine et rend la connexion qu'elle remplace. */
export function takeTablet(room: Room, connection: number, key: string): number | null {
  const [given, expected] = [Buffer.from(key), Buffer.from(room.tabletKey)];
  check(given.length === expected.length && timingSafeEqual(given, expected),
    'NOT_DISPLAY', 'Réouverture réservée à la tablette d’origine.');
  const replaced = room.tablet;
  room.tablet = connection;
  room.emptySince = null;
  room.game.setTabletPresent(true);
  return replaced;
}

export function joinRoom(room: Room, connection: number, request: Join): { player: Player; replaced: number | null } {
  const { players, game } = room;
  let player: Player;
  if ('token' in request) player = reclaimSeat(players, request.token);
  else {
    check(game.state.phase === 'LOBBY', 'STARTED', 'La partie est déjà lancée.');
    player = takeSeat(players, request.name, game.config.expected);
  }
  const replaced = connect(player, connection);
  room.emptySince = null;
  game.syncPause();
  game.dealWhenComplete();
  return { player, replaced };
}

/** Une connexion se ferme. La place et la table restent disponibles pour une reprise. */
export function leaveRoom(room: Room, connection: number): void {
  if (room.tablet === connection) {
    room.tablet = null;
    room.game.setTabletPresent(false);
  }
  const player = room.players.byConnection(connection);
  if (player) disconnect(player);
  room.game.syncPause();
  const occupied = room.tablet !== null || room.players.all().some((p) => p.connection !== null);
  if (!occupied) room.emptySince ??= room.game.now();
}

/** Supprime les tables sans aucune connexion depuis `ttl` millisecondes. */
export function sweepRooms(rooms: RoomRepository, now: number, ttl: number): void {
  for (const room of rooms.all()) {
    if (room.emptySince !== null && now - room.emptySince >= ttl) rooms.remove(room);
  }
}
