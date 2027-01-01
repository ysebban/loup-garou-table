import { timingSafeEqual } from 'node:crypto';
import { Game } from '../game/game.core.ts';
import { configure } from '../game/game.setup.ts';
import { cleanName, connect, disconnect, reclaimSeat, takeSeat } from '../player/player.core.ts';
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
    code, players, tabletKey: randomId(24), tablet: null, claims: new Map(), lastClaim: 100 + Math.floor(Math.random() * 800), emptySince: now(),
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
    const taken = players.byName(cleanName(request.name));
    check(!taken, 'NAME_TAKEN', 'Ce pseudo est déjà connecté. Si c’est toi, ferme l’autre page et réessaie dans une minute.');
    check(game.state.phase === 'LOBBY', 'STARTED', 'La partie est déjà lancée. Pour reprendre ta place, entre ton pseudo de départ.');
    player = takeSeat(players, request.name, game.config.expected);
  }
  const replaced = connect(player, connection);
  room.emptySince = null;
  game.syncPause();
  return { player, replaced };
}

/** Libère une place du salon, et rend la connexion qui l'occupait. */
export function removePlayer({ players, game }: Room, player: Player): number | null {
  check(game.state.phase === 'LOBBY', 'STARTED', 'Les cartes sont déjà distribuées.');
  players.remove(player.id);
  const { connection } = player;
  // Une voix encore en préparation ne doit plus rien envoyer à ce téléphone.
  player.connection = null;
  return connection;
}

/** Place tenue par ce pseudo, si son téléphone n'est plus connecté : un autre navigateur peut la demander. */
export function vacantSeat({ players }: Room, name: string): Player | undefined {
  const player = players.byName(cleanName(name));
  return player?.connection === null ? player : undefined;
}

/** Enregistre la demande d'une place et rend son numéro. */
export function claimSeat(room: Room, player: Player, phone: number): number {
  const number = ++room.lastClaim;
  room.claims.set(player.id, { phone, number });
  return number;
}

/** La place passe au navigateur qui l'a demandée. L'ancien ne pourra plus la reprendre. */
export function transferSeat(room: Room, connection: number, player: Player): void {
  player.token = randomId(24);
  connect(player, connection);
  room.emptySince = null;
  room.game.syncPause();
}

/** Une connexion se ferme. La place et la table restent disponibles pour une reprise. `closed` : la page a été fermée. */
export function leaveRoom(room: Room, connection: number, closed = false): void {
  if (room.tablet === connection) {
    room.tablet = null;
    room.game.setTabletPresent(false);
  }
  const player = room.players.byConnection(connection);
  if (player) disconnect(player, closed);
  room.game.syncPause();
  const occupied = room.tablet !== null || room.players.all().some((p) => p.connection !== null);
  if (!occupied) room.emptySince ??= room.game.now();
}

/** Supprime et rend les tables sans aucune connexion depuis `ttl` millisecondes. */
export function sweepRooms(rooms: RoomRepository, now: number, ttl: number): Room[] {
  const stale = rooms.all().filter(({ emptySince }) => emptySince !== null && now - emptySince >= ttl);
  for (const room of stale) rooms.remove(room);
  return stale;
}
