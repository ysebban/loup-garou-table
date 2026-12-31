import { GameError } from '../shared/errors.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import { validator } from '../shared/validate.ts';
import type { Connection, Log } from './connection.ts';
import type { Publisher } from './publisher.ts';
import type { Route } from './route.ts';
import { Ping } from './transport.messages.ts';

const ping = validator(Ping);

/** Reçoit les trames brutes, choisit la route et publie les écrans qu'elle a changés. */
export function dispatcher(routes: readonly Route[], publisher: Publisher, log: Log) {
  const byType = new Map(routes.map((route) => [route.type, route]));

  return async (raw: string, connection: Connection): Promise<void> => {
    let message: unknown;
    try { message = JSON.parse(raw); } catch { message = null; }
    if (!message || typeof message !== 'object') return connection.fail('BAD_JSON', 'JSON invalide.');
    if (ping.check(message)) return connection.pong();
    try {
      const route = 't' in message && typeof message.t === 'string' ? byType.get(message.t) : undefined;
      if (!route) throw new GameError('BAD_TYPE', 'Commande inconnue.');
      if (route.opens && !('v' in message && message.v === PROTOCOL)) {
        // Un ancien onglet sait afficher ce message : il ne connaît pas encore la version.
        throw new GameError('BAD_VERSION', 'Nouvelle version du jeu. Rechargez la page.');
      }
      const change = await route.run(message, connection);
      if (connection.room) publisher.publish(connection.room, change);
    } catch (error) {
      if (error instanceof GameError) return connection.fail(error.code, error.message);
      log('ERREUR', error);
      connection.fail('INTERNAL', 'Erreur serveur.');
    }
  };
}
