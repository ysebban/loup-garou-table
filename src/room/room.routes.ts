import type { Connection } from '../transport/connection.ts';
import type { ConnectionRepository } from '../transport/connection.repository.ts';
import { openingRoute } from '../transport/route.ts';
import { type RoomDeps, findRoom, openRoom, takeTablet } from './room.core.ts';
import { Create, Watch } from './room.messages.ts';
import type { Room } from './room.model.ts';

/** Présente la table à sa tablette : invitation, clé de reprise, puis première vue. */
export type Welcome = (tablet: Connection, room: Room) => Promise<void>;

export interface TabletDeps { connections: ConnectionRepository; welcome: Welcome }

/** Ferme proprement l'écran remplacé, sans libérer la place reprise. */
export function supersede(connections: ConnectionRepository, id: number | null, reason: string): void {
  const previous = connections.get(id);
  if (!previous) return;
  previous.room = null;
  previous.close(4000, reason);
}

export async function seatTablet({ connections, welcome }: TabletDeps, tablet: Connection, room: Room, key: string) {
  const replaced = takeTablet(room, tablet.id, key);
  tablet.room = room;
  supersede(connections, replaced, 'tablette remplacée');
  await welcome(tablet, room);
  return 'all' as const;
}

export const createRoute = (deps: TabletDeps & RoomDeps) =>
  openingRoute('create', Create, ({ config }, tablet) => {
    const room = openRoom(deps, config);
    return seatTablet(deps, tablet, room, room.tabletKey);
  });

export const watchRoute = (deps: TabletDeps & RoomDeps) =>
  openingRoute('watch', Watch, ({ code, tabletKey }, tablet) =>
    seatTablet(deps, tablet, findRoom(deps.rooms, code), tabletKey));
