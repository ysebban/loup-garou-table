import type { Change } from './game/game.core.ts';
import { tabletTable } from './game/game.views.ts';
import { actRoute } from './game/game.routes.ts';
import type { NameRepository } from './narration/names.repository.ts';
import { admitRoute, joinRoute, removeRoute, sayRoute, showClaims } from './player/player.routes.ts';
import type { RoomDeps } from './room/room.core.ts';
import { invitation } from './room/room.link.ts';
import type { Room } from './room/room.model.ts';
import { type TabletDeps, type Welcome, createRoute } from './room/room.routes.ts';
import type { ConnectionRepository } from './transport/connection.repository.ts';
import type { Connection, Log } from './transport/connection.ts';
import type { Pages } from './transport/http.ts';
import { toTablet } from './transport/publisher.ts';
import type { Route } from './transport/route.ts';

export interface EditionContext extends RoomDeps {
  connections: ConnectionRepository;
  names: NameRepository | null;
  /** Adresse que les téléphones doivent ouvrir, vue depuis cette tablette. */
  baseUrl: (tablet: Connection) => string;
  log: Log;
}

/** Ce qui distingue une instance : ses commandes, ses pages et ce que montre sa tablette. */
export interface Edition {
  readonly pages: Pages;
  readonly welcome: Welcome;
  showTable(tablet: Connection, room: Room): void;
  /** Appelé à chaque battement de l'horloge, après celui de la partie. */
  tick?(room: Room): Change;
  routes(deps: TabletDeps & RoomDeps): Route[];
}
export type EditionFactory = (context: EditionContext) => Edition;

const PAGES: Record<string, string> = {
  '/mj': '/table.html', '/mj.html': '/table.html', '/join': '/player.html', '/index.html': '/player.html',
};

/** Le jeu servi au public. */
export const tableEdition: EditionFactory = ({ baseUrl, names, connections }) => ({
  // Le QR mène à /join?code=XXXX. Sans code, /join le demande. Les anciens QR menaient à /?code=XXXX.
  pages: ({ pathname, search, searchParams }) =>
    pathname === '/join/' ? { redirect: `/join${search}` }
      : pathname === '/' ? (searchParams.get('code') ? '/player.html' : '/table.html') : PAGES[pathname] ?? pathname,
  async welcome(tablet, room) {
    const { code, tabletKey } = room;
    const link = await invitation(baseUrl(tablet), code);
    tablet.send(toTablet, { t: 'display', code, tabletKey, ...link });
    if (room.claims.size) showClaims(connections, room);
  },
  showTable: (tablet, room) => tablet.send(toTablet, tabletTable(room.game, room.code)),
  routes: (deps) => [createRoute(deps), joinRoute({ ...deps, names }), admitRoute({ ...deps, names }), removeRoute(deps), sayRoute({ ...deps, names }), actRoute],
});
