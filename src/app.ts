import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type EditionFactory, tableEdition } from './edition.ts';
import { advanceRoute, composeRoute, nightInputRoute } from './game/game.routes.ts';
import { NameRepository, type Speak } from './narration/names.repository.ts';
import { NarrationRepository } from './narration/narration.repository.ts';
import { narrateRoute } from './narration/narration.routes.ts';
import { dropClaims } from './player/player.routes.ts';
import { sweepRooms } from './room/room.core.ts';
import { baseUrl } from './room/room.link.ts';
import { RoomRepository } from './room/room.repository.ts';
import { watchRoute } from './room/room.routes.ts';
import { PROTOCOL } from './shared/protocol.ts';
import { secureRandom } from './shared/random.ts';
import { ConnectionRepository } from './transport/connection.repository.ts';
import type { Connection, Log } from './transport/connection.ts';
import { dispatcher } from './transport/dispatch.ts';
import { httpHandler } from './transport/http.ts';
import { Publisher } from './transport/publisher.ts';
import { checkHeartbeats, openSockets } from './transport/socket.ts';
import { StaticRepository } from './transport/static.repository.ts';

export interface AppOptions {
  /** Dossier des pages construites par Vite. */
  pagesDir: string;
  /** Dossiers de prises de voix, du préféré au repli. */
  narrationDirs?: string[];
  /** Voix qui dit les prénoms. Sans elle, ils se lisent à l'écran. */
  speak?: Speak | null;
  /** Adresse publique, qui fixe aussi l'origine admise. */
  publicUrl?: string | null;
  release?: string;
  edition?: EditionFactory;
  log?: Log;
  headers?: Record<string, string>;
  // Réglages des tests.
  random?: () => number;
  pace?: number;
  tickMs?: number;
  heartbeatMs?: number;
  /** Une soirée a des temps morts : une table sans connexion reste 30 minutes. */
  emptyRoomMs?: number;
}

/** Assemble une instance. Tout l'état vit dans ses dépôts en mémoire et disparaît avec elle. */
export function createApp(options: AppOptions) {
  const { publicUrl = null, log = () => {}, random = secureRandom, pace = 1, headers = {} } = options;
  const now = Date.now;
  const rooms = new RoomRepository();
  const connections = new ConnectionRepository();
  const narration = (options.narrationDirs ?? []).reduce<NarrationRepository | null>(
    (bank, directory) => bank ?? NarrationRepository.load(directory, log), null);
  const names = options.speak ? new NameRepository(options.speak) : null;
  let port = 0;

  const context = { rooms, connections, now, random, pace, names, log };
  const edition = (options.edition ?? tableEdition)({
    ...context,
    baseUrl: ({ host, secure }: Connection) => baseUrl({ host, secure, port, publicUrl }),
  });
  const publisher = new Publisher(connections, edition.showTable);
  const deps = { ...context, welcome: edition.welcome };
  const routes = [...edition.routes(deps), watchRoute(deps), composeRoute, advanceRoute, nightInputRoute, narrateRoute(narration, names)];

  const server = createServer(httpHandler({
    headers, files: StaticRepository.load(options.pagesDir), pages: edition.pages,
    health: () => ({ ok: true, games: rooms.size, release: options.release ?? 'dev', protocol: PROTOCOL }),
  }));
  const sockets = openSockets({
    server, connections, publisher, log,
    receive: dispatcher(routes, publisher, log),
    origin: publicUrl && new URL(publicUrl).origin,
  });

  const clock = setInterval(() => {
    for (const room of rooms.all()) {
      // Une table en défaut n'arrête pas les autres.
      try {
        publisher.publish(room, room.game.tick());
        publisher.publish(room, edition.tick?.(room) ?? null);
      } catch (error) { log('ERREUR', error); }
    }
    for (const room of sweepRooms(rooms, now(), options.emptyRoomMs ?? 30 * 60 * 1000)) dropClaims(connections, room);
  }, options.tickMs ?? 250);
  const heartbeat = setInterval(() => checkHeartbeats(connections), options.heartbeatMs ?? 20_000);

  return {
    rooms,
    async listen(wanted: number, host: string): Promise<number> {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(wanted, host, resolve);
      });
      port = (server.address() as AddressInfo).port;
      return port;
    },
    /** Arrêt voulu : prévient les écrans (1012, redémarrage) puis libère le port. Les parties sont perdues. */
    async close(): Promise<void> {
      clearInterval(clock);
      clearInterval(heartbeat);
      for (const connection of connections.all()) connection.close(1012, 'redémarrage');
      sockets.close();
      const closed = new Promise<void>((resolve) => { server.close(() => resolve()); });
      // Une connexion ouverte d'avance ou une requête inachevée retiendrait l'arrêt plus d'une minute.
      const forced = setTimeout(() => {
        for (const connection of connections.all()) connection.terminate();
        server.closeAllConnections();
      }, 1000);
      server.closeIdleConnections();
      await closed;
      clearTimeout(forced);
    },
  };
}
