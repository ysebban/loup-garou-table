import type { NameRepository } from '../narration/names.repository.ts';
import { findRoom, joinRoom } from '../room/room.core.ts';
import type { Room } from '../room/room.model.ts';
import type { RoomRepository } from '../room/room.repository.ts';
import { supersede } from '../room/room.routes.ts';
import { check } from '../shared/errors.ts';
import type { ConnectionRepository } from '../transport/connection.repository.ts';
import { toPlayer } from '../transport/publisher.ts';
import { openingRoute, playerRoute } from '../transport/route.ts';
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

export const joinRoute = (deps: JoinDeps) =>
  openingRoute('join', Join, (request, phone) => {
    const room = findRoom(deps.rooms, request.code);
    const { player, replaced } = joinRoom(room, phone.id, request);
    phone.room = room;
    supersede(deps.connections, replaced, 'remplacé');
    phone.send(toPlayer, { t: 'joined', code: room.code, id: player.id, token: player.token, name: player.name });
    introduce(deps, room, player);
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
