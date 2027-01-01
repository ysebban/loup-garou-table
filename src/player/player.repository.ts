import type { Player } from './player.model.ts';

export const idsOf = (players: readonly Player[]): string[] => players.map((p) => p.id);
export const namesOf = (players: readonly Player[]): string => players.map((p) => p.name).join(', ');

/** Places d'une table, dans l'ordre d'arrivée. En mémoire : elles disparaissent avec le processus. */
export class PlayerRepository {
  readonly #byId = new Map<string, Player>();

  add(player: Player): void { this.#byId.set(player.id, player); }
  remove(id: string): void { this.#byId.delete(id); }
  get size(): number { return this.#byId.size; }
  get(id: string): Player | undefined { return this.#byId.get(id); }
  all(): Player[] { return [...this.#byId.values()]; }
  alive(): Player[] { return this.all().filter((p) => p.alive); }

  byToken(token: string): Player | undefined { return this.all().find((p) => p.token === token); }
  byConnection(connection: number): Player | undefined {
    return this.all().find((p) => p.connection === connection);
  }
  byName(name: string): Player | undefined {
    return this.all().find((p) => p.name.toLowerCase() === name.toLowerCase());
  }
}
