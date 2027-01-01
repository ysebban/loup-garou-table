import { PAGE_CLOSED } from '../../src/shared/protocol.ts';
import type { Contract } from './contract.ts';

export interface LinkEvents<M> {
  open(): void;
  message(message: M): void;
  /** `superseded` : le même siège vient d'être ouvert ailleurs, ne pas se reconnecter. */
  lost(superseded: boolean): void;
  /** Message que cette page ne comprend pas : elle est sans doute plus ancienne que le serveur. */
  unreadable(): void;
}

const PING_MS = 15_000;
/** Délai laissé au serveur pour répondre à un ping. */
const SILENCE_MS = 25_000;
const PROBE_MS = 3_000;
const SUPERSEDED = 4000;

/** Connexion unique au serveur : reprise progressive, détection des sockets mortes, contrat vérifié à la réception. */
export class Link<In, Out extends object> {
  readonly #path: string;
  readonly #contract: Contract<In>;
  readonly #events: LinkEvents<In>;
  #socket: WebSocket | null = null;
  #retries = 0;
  #retry: ReturnType<typeof setTimeout> | undefined;
  #lastSeen = 0;
  /** Envoi du premier ping resté sans réponse, ou 0. Un onglet caché, aux minuteries bridées, ne passe pas pour muet. */
  #unanswered = 0;
  #superseded = false;

  constructor(path: string, contract: Contract<In>, events: LinkEvents<In>) {
    this.#path = path;
    this.#contract = contract;
    this.#events = events;
    setInterval(() => {
      if (!this.isOpen) return;
      if (this.#unanswered && Date.now() - this.#unanswered > SILENCE_MS) return this.reconnect();
      this.#unanswered ||= Date.now();
      this.#write({ t: 'ping' });
    }, PING_MS);
    // Seule une page fermée le dit. Verrouiller son téléphone ou changer d'application ne quitte pas la table.
    window.addEventListener('pagehide', () => this.#socket?.close(PAGE_CLOSED));
    window.addEventListener('pageshow', ({ persisted }) => { if (persisted && !this.#superseded) this.reconnect(); });
    window.addEventListener('online', () => this.#probe());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.#probe(); });
  }

  get isOpen(): boolean { return this.#socket?.readyState === WebSocket.OPEN; }

  connect(): void {
    clearTimeout(this.#retry);
    this.#superseded = false;
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${this.#path}`);
    this.#socket = socket;
    const current = () => socket === this.#socket;
    socket.onopen = () => {
      if (!current()) return;
      this.#retries = 0;
      this.#unanswered = 0;
      this.#lastSeen = Date.now();
      this.#events.open();
    };
    socket.onmessage = ({ data }) => {
      if (!current()) return;
      this.#lastSeen = Date.now();
      this.#unanswered = 0;
      const message = parse(String(data));
      if (this.#contract.check(message)) this.#events.message(message);
      else this.#events.unreadable();
    };
    socket.onclose = ({ code }) => {
      if (!current()) return;
      this.#socket = null;
      this.#superseded = code === SUPERSEDED;
      if (!this.#superseded) {
        this.#retries = Math.min(this.#retries + 1, 5);
        this.#retry = setTimeout(() => this.connect(), 250 * 2 ** this.#retries);
      }
      this.#events.lost(this.#superseded);
    };
  }

  /** Abandonne la socket courante, peut-être morte, et recommence tout de suite. */
  reconnect(): void {
    const old = this.#socket;
    this.#socket = null;
    this.#retries = 0;
    if (old) {
      old.close();
      // Une commande partie sur une socket morte n'aura pas de réponse : l'écran doit la redemander.
      this.#events.lost(false);
    }
    this.connect();
  }

  send(message: Out): boolean { return this.#write(message); }

  #write(message: object): boolean {
    if (!this.isOpen) return false;
    this.#socket!.send(JSON.stringify(message));
    return true;
  }

  /** Au retour de veille, une socket peut être morte sans que le navigateur le sache. */
  #probe(): void {
    if (this.#superseded) return;
    const socket = this.#socket;
    if (!socket) return this.reconnect();
    if (!this.isOpen) return;
    const asked = Date.now();
    this.#write({ t: 'ping' });
    setTimeout(() => { if (socket === this.#socket && this.#lastSeen < asked) this.reconnect(); }, PROBE_MS);
  }
}

function parse(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}
