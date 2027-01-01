import { PlayerChannel, TabletChannel } from '../channels.ts';
import type { Change } from '../game/game.core.ts';
import { personal } from '../game/game.views.ts';
import type { Room } from '../room/room.model.ts';
import { type Connection, outlet } from './connection.ts';
import type { ConnectionRepository } from './connection.repository.ts';

export const toPlayer = outlet('joueur', PlayerChannel);
export const toTablet = outlet('tablette', TabletChannel);

/** Envoie à chaque écran sa propre projection. Aucune donnée n'est ajoutée après la projection. */
export class Publisher {
  readonly #connections: ConnectionRepository;
  readonly #showTable: (tablet: Connection, room: Room) => void;

  constructor(connections: ConnectionRepository, showTable: (tablet: Connection, room: Room) => void) {
    this.#connections = connections;
    this.#showTable = showTable;
  }

  publish(room: Room, change: Change): void {
    if (!change) return;
    const tablet = this.#connections.get(room.tablet);
    if (tablet) this.#showTable(tablet, room);
    if (change === 'tablet') return;
    for (const player of room.players.all()) {
      this.#connections.get(player.connection)?.send(toPlayer, personal(room.game, room.code, player));
    }
  }
}
