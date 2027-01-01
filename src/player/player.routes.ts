import type { NameRepository } from '../narration/names.repository.ts';
import { claimSeat, findRoom, joinRoom, removePlayer, transferSeat, vacantSeat } from '../room/room.core.ts';
import { Admit, Remove } from '../room/room.messages.ts';
import type { Room } from '../room/room.model.ts';
import type { RoomRepository } from '../room/room.repository.ts';
import { supersede } from '../room/room.routes.ts';
import { check } from '../shared/errors.ts';
import type { ConnectionRepository } from '../transport/connection.repository.ts';
import type { Connection } from '../transport/connection.ts';
import { toPlayer, toTablet } from '../transport/publisher.ts';
import { openingRoute, playerRoute, tabletRoute } from '../transport/route.ts';
import { cleanName } from './player.core.ts';
import { Join, SPOKEN_LENGTH, Say } from './player.messages.ts';
import type { Player } from './player.model.ts';

interface JoinDeps { rooms: RoomRepository; connections: ConnectionRepository; names: NameRepository | null }
type VoiceDeps = Pick<JoinDeps, 'connections' | 'names'>;

/** Nouveaux essais si la voix ne répond pas à l'arrivée du joueur, et délai entre deux, en millisecondes. */
const RETRIES = 3;
const RETRY_MS = 20_000;

/** La nuit, tous les téléphones reçoivent exactement les mêmes messages. */
const dark = ({ game }: Room): boolean => game.state.phase === 'NIGHT' || game.state.phase === 'BOND';

function sendTake({ connections }: VoiceDeps, room: Room, player: Player, spoken: string, clip: string | null): void {
  if (!dark(room)) connections.get(player.connection)?.send(toPlayer, { t: 'name_take', spoken, clip });
}

/** Prépare les annonces de ce joueur sans faire attendre son arrivée. */
function introduce(deps: VoiceDeps, room: Room, player: Player, retries = RETRIES): void {
  // Un MJ humain lit lui-même les annonces.
  if (room.game.config.human) return;
  const { spoken } = player;
  void deps.names?.prepare(spoken).then((clip) => {
    if (player.spoken !== spoken) return;
    if (clip) sendTake(deps, room, player, spoken, clip);
    else if (retries) setTimeout(() => introduce(deps, room, player, retries - 1), RETRY_MS).unref();
  });
}

/** Montre à la tablette les places demandées depuis un autre navigateur. */
export function showClaims(connections: ConnectionRepository, { tablet, claims, players }: Room): void {
  const seats = [...claims].map(([id, { number }]) => ({ id, claim: number, name: players.get(id)!.name }));
  connections.get(tablet)?.send(toTablet, { t: 'claims', seats });
}

/** Ce téléphone ne demande plus rien. */
export function withdrawClaim(connections: ConnectionRepository, phone: Connection): void {
  const room = phone.waiting;
  phone.waiting = null;
  const claim = room && [...room.claims].find(([, { phone: id }]) => id === phone.id);
  if (!claim) return;
  room.claims.delete(claim[0]);
  showClaims(connections, room);
}

/** Écarte la demande faite sur cette place, avec la raison. */
function dismissClaim(connections: ConnectionRepository, room: Room, player: Player, reason: string): void {
  const rival = connections.get(room.claims.get(player.id)?.phone ?? null);
  if (!rival) return;
  withdrawClaim(connections, rival);
  rival.fail('REFUSED', reason);
}

/** La table a été supprimée : plus personne ne répondra. */
export function dropClaims(connections: ConnectionRepository, { claims }: Room): void {
  for (const { phone: id } of claims.values()) {
    const phone = connections.get(id);
    if (!phone) continue;
    phone.waiting = null;
    phone.fail('NO_GAME', 'Cette table n’existe plus.');
  }
  claims.clear();
}

function welcome(deps: JoinDeps, room: Room, phone: Connection, player: Player): void {
  phone.room = room;
  phone.send(toPlayer, { t: 'joined', code: room.code, id: player.id, token: player.token, name: player.name });
  introduce(deps, room, player);
}

export const joinRoute = (deps: JoinDeps) =>
  openingRoute('join', Join, (request, phone) => {
    const { connections } = deps;
    withdrawClaim(connections, phone);
    const room = findRoom(deps.rooms, request.code);
    const vacant = 'name' in request ? vacantSeat(room, request.name) : undefined;
    if (vacant) {
      // Le code et un pseudo ne prouvent rien : sans accord, on lirait la carte d'une personne dont le téléphone dort.
      dismissClaim(connections, room, vacant, 'Cette place vient d’être demandée par un autre téléphone.');
      phone.waiting = room;
      phone.send(toPlayer, { t: 'claiming', claim: claimSeat(room, vacant, phone.id) });
      showClaims(connections, room);
      return null;
    }
    const { player, replaced } = joinRoom(room, phone.id, request);
    dismissClaim(connections, room, player, 'Cette place vient d’être reprise par son téléphone.');
    supersede(connections, replaced, 'remplacé');
    welcome(deps, room, phone, player);
    return 'all';
  });

/** La tablette accepte ou refuse un navigateur qui demande une place. */
export const admitRoute = (deps: JoinDeps) =>
  tabletRoute('admit', Admit, ({ id, claim, accept }, room) => {
    const { connections } = deps;
    const player = room.players.get(id);
    const asked = room.claims.get(id);
    const phone = asked?.number === claim ? connections.get(asked.phone) : undefined;
    check(player && phone, 'STALE', 'Cette demande n’attend plus.');
    if (!accept) {
      dismissClaim(connections, room, player, 'La tablette a refusé. Vérifie ton pseudo.');
      return null;
    }
    withdrawClaim(connections, phone);
    transferSeat(room, phone.id, player);
    welcome(deps, room, phone, player);
    return 'all';
  });

/** La tablette retire quelqu'un du salon. Son téléphone revient au formulaire, et peut redemander une place. */
export const removeRoute = ({ connections }: Pick<JoinDeps, 'connections'>) =>
  tabletRoute('remove', Remove, ({ id }, room) => {
    const player = room.players.get(id);
    check(player, 'BAD_PLAYER', 'Cette personne n’est plus à la table.');
    const phone = connections.get(removePlayer(room, player));
    dismissClaim(connections, room, player, 'Cette place n’existe plus. Entre ton pseudo pour revenir.');
    if (phone) {
      phone.room = null;
      phone.fail('REMOVED', 'La tablette t’a retiré de la table.');
    }
    return 'all';
  });

/** Essaie une autre écriture du prénom. Elle n'est gardée que si la voix a su la dire. */
export function sayRoute(deps: VoiceDeps) {
  const busy = new WeakSet<Player>();
  return playerRoute('say', Say, async (request, room, player) => {
    const { names } = deps;
    check(names, 'FORBIDDEN', 'La voix n’est pas disponible.');
    check(!dark(room), 'FORBIDDEN', 'Attends le matin.');
    check(!busy.has(player), 'FORBIDDEN', 'Estelle apprend déjà ton prénom.');
    const spoken = cleanName(request.spoken, SPOKEN_LENGTH);
    check(spoken, 'BAD_NAME', 'Écris ton prénom comme il se prononce.');
    busy.add(player);
    const clip = await names.prepare(spoken).finally(() => busy.delete(player));
    if (clip) player.spoken = spoken;
    sendTake(deps, room, player, spoken, clip);
    return null;
  });
}
