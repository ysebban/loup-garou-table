import { TabletChannel } from './channels.ts';
import { tabletTable } from './game/game.views.ts';
import { actRoute } from './game/game.routes.ts';
import type { NameRepository } from './narration/names.repository.ts';
import { joinRoute, sayRoute } from './player/player.routes.ts';
import type { RoomDeps } from './room/room.core.ts';
import { invitation } from './room/room.link.ts';
import type { Room } from './room/room.model.ts';
import { type TabletDeps, type Welcome, createRoute } from './room/room.routes.ts';
import type { ConnectionRepository } from './transport/connection.repository.ts';
import { type Connection, type Log, outlet } from './transport/connection.ts';
import type { Pages } from './transport/http.ts';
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
  routes(deps: TabletDeps & RoomDeps): Route[];
}
export type EditionFactory = (context: EditionContext) => Edition;

const toTablet = outlet('tablette', TabletChannel);
const PAGES: Record<string, string> = { '/mj': '/table.html', '/mj.html': '/table.html', '/index.html': '/player.html' };

/** Le jeu servi au public. */
export const tableEdition: EditionFactory = ({ baseUrl, names }) => ({
  // Le QR mène à /?code=XXXX, l'écran du joueur. Sans code, l'accueil est la tablette commune.
  pages: ({ pathname, searchParams }) =>
    pathname === '/' ? (searchParams.get('code') ? '/player.html' : '/table.html') : PAGES[pathname] ?? pathname,
  async welcome(tablet, room) {
    const { code, tabletKey } = room;
    const link = await invitation(baseUrl(tablet), code);
    tablet.send(toTablet, { t: 'display', code, tabletKey, ...link });
  },
  showTable: (tablet, room) => tablet.send(toTablet, tabletTable(room.game, room.code)),
  routes: (deps) => [createRoute(deps), joinRoute({ ...deps, names }), sayRoute({ ...deps, names }), actRoute],
});
