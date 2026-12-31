import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import { leaveRoom } from '../room/room.core.ts';
import { Connection, type Log } from './connection.ts';
import type { ConnectionRepository } from './connection.repository.ts';
import type { Publisher } from './publisher.ts';

const MAX_MESSAGE_BYTES = 4096;
const MAX_MESSAGES_PER_SECOND = 40;

export interface SocketDeps {
  server: Server;
  connections: ConnectionRepository;
  publisher: Publisher;
  receive: (raw: string, connection: Connection) => Promise<void>;
  /** Seule origine admise pour un navigateur, ou null en local. */
  origin: string | null;
  log: Log;
}

export function openSockets({ server, connections, publisher, receive, origin, log }: SocketDeps): WebSocketServer {
  const sockets = new WebSocketServer({
    server, maxPayload: MAX_MESSAGE_BYTES,
    verifyClient: (info: { origin?: string }) => !origin || !info.origin || info.origin === origin,
  });
  // Le serveur HTTP signale déjà ses erreurs, comme un port occupé, à celui qui le démarre.
  sockets.on('error', () => {});
  let nextId = 1;

  sockets.on('connection', (socket, request) => {
    const connection = new Connection(nextId++, socket, {
      host: request.headers.host ?? '', secure: request.headers['x-forwarded-proto'] === 'https',
    }, log);
    connections.add(connection);
    let second = 0;
    let messages = 0;

    socket.on('pong', () => { connection.responsive = true; });
    // Sans cet écouteur, une trame invalide arrêterait le serveur.
    socket.on('error', (error) => log('ws', error.message));
    socket.on('message', (raw) => {
      // Un écran remplacé peut encore parler pendant sa fermeture : il ne doit pas reprendre la table.
      if (socket.readyState !== socket.OPEN) return;
      const current = Math.floor(Date.now() / 1000);
      if (current !== second) [second, messages] = [current, 0];
      if (++messages > MAX_MESSAGES_PER_SECOND || connection.saturated) return connection.terminate();
      void receive(raw.toString(), connection);
    });
    socket.on('close', () => {
      const { room } = connection;
      connections.remove(connection);
      if (!room) return;
      try {
        leaveRoom(room, connection.id);
        publisher.publish(room, 'all');
      } catch (error) { log('ERREUR', error); }
    });
  });
  return sockets;
}

/** Coupe les téléphones en veille ou hors réseau : sans réponse au ping précédent, ils sont absents. */
export function checkHeartbeats(connections: ConnectionRepository): void {
  for (const connection of connections.all()) {
    if (!connection.responsive) {
      connection.terminate();
      continue;
    }
    connection.responsive = false;
    connection.ping();
  }
}
