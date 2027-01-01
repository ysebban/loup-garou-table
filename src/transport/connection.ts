import type { WebSocket } from 'ws';
import type { Room } from '../room/room.model.ts';
import { ErrorMessage, Pong } from './transport.messages.ts';
import type { ErrorCode } from '../shared/errors.ts';
import { type Static, type TSchema, Type } from '../shared/schema.ts';
import { type Validated, validator } from '../shared/validate.ts';

export type Log = (...details: unknown[]) => void;

/** Sortie typée et contrôlée vers une audience. */
export interface Outlet<S extends TSchema> extends Validated<S> { readonly audience: string }
export const outlet = <S extends TSchema>(audience: string, schema: S): Outlet<S> => ({ audience, ...validator(schema) });

const toAnyone = outlet('commune', Type.Union([Pong, ErrorMessage]));

/** Une connexion WebSocket et la place ou la tablette qu'elle occupe. */
export class Connection {
  readonly id: number;
  readonly host: string;
  readonly secure: boolean;
  readonly #socket: WebSocket;
  readonly #log: Log;
  /** Table à laquelle cet écran est lié. */
  room: Room | null = null;
  /** Table où ce téléphone attend qu'on lui rende sa place. */
  waiting: Room | null = null;
  readonly since = Date.now();
  /** Remis à vrai par chaque pong. Un téléphone hors réseau ne ferme pas toujours sa connexion. */
  responsive = true;

  constructor(id: number, socket: WebSocket, origin: { host: string; secure: boolean }, log: Log) {
    this.id = id;
    this.host = origin.host;
    this.secure = origin.secure;
    this.#socket = socket;
    this.#log = log;
  }

  /** Dernière barrière avant le réseau : un message hors contrat n'est jamais envoyé. */
  send<S extends TSchema>(to: Outlet<S>, message: Static<S>): void {
    if (this.#socket.readyState !== this.#socket.OPEN) return;
    if (to.check(message)) {
      this.#socket.send(JSON.stringify(message));
      return;
    }
    this.#log(`Envoi bloqué vers l’audience ${to.audience} :`, to.paths(message).join(', '));
    this.fail('INTERNAL', 'Erreur serveur.');
  }

  fail(code: ErrorCode, message: string): void { this.send(toAnyone, { t: 'error', code, message }); }
  pong(): void { this.send(toAnyone, { t: 'pong' }); }

  get saturated(): boolean { return this.#socket.bufferedAmount > 1024 * 1024; }
  ping(): void { this.#socket.ping(); }
  close(code: number, reason: string): void { this.#socket.close(code, reason); }
  terminate(): void { this.#socket.terminate(); }
}
