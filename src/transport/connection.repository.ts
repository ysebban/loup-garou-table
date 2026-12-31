import type { Connection } from './connection.ts';

/** Connexions ouvertes sur ce processus. */
export class ConnectionRepository {
  readonly #byId = new Map<number, Connection>();

  add(connection: Connection): void { this.#byId.set(connection.id, connection); }
  get(id: number | null): Connection | undefined { return id === null ? undefined : this.#byId.get(id); }
  remove(connection: Connection): void { this.#byId.delete(connection.id); }
  all(): Connection[] { return [...this.#byId.values()]; }
}
