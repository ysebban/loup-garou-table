import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import WebSocket from 'ws';
import { type AppOptions, createApp } from '../../src/app.ts';
import { PlayerChannel, TabletChannel } from '../../src/channels.ts';
import type { Personal, TabletTable } from '../../src/game/game.messages.ts';
import type { GameSetup } from '../../src/room/room.messages.ts';
import { validator } from '../../src/shared/validate.ts';
import { PAGE_CLOSED, PROTOCOL } from '../../src/shared/protocol.ts';

export const setup: GameSetup = {
  expected: 5, wolves: 1, roles: [], tie: 'runoff', human: false, electMayor: false, sleepwalking: false, phones: false,
};
export const V = { v: PROTOCOL } as const;

const onTablet = validator(TabletChannel);
const onPlayer = validator(PlayerChannel);

const temporaries: string[] = [];
process.once('exit', () => { for (const directory of temporaries) rmSync(directory, { recursive: true, force: true }); });

/** Dossier temporaire, effacé à la fin du fichier de test. */
export function temporary(): string {
  const directory = mkdtempSync(join(tmpdir(), 'lg-test-'));
  temporaries.push(directory);
  return directory;
}

/** Pages factices : ces tests portent sur le serveur, pas sur le navigateur. */
export function pages(files = ['table.html', 'player.html']): string {
  const directory = temporary();
  for (const file of files) writeFileSync(join(directory, file), file);
  return directory;
}

/** Serveur réel sur un port libre, avec un tirage fixe et une horloge accélérée. */
export async function serve(t: TestContext, options: Partial<AppOptions> & { port?: number } = {}) {
  const { port: wanted = 0, ...rest } = options;
  const app = createApp({ pagesDir: pages(), random: () => 0.999, pace: 0.01, tickMs: 5, ...rest });
  const port = await app.listen(wanted, '127.0.0.1');
  let open = true;
  const stop = async () => { if (open) { open = false; await app.close(); } };
  t.after(stop);
  return { app, port, stop, url: `http://127.0.0.1:${port}` };
}

type Message = Record<string, any>;

/** Écran simulé. Tout message reçu doit respecter le contrat de son audience. */
export class Client {
  readonly messages: Message[] = [];
  readonly closed: Promise<number>;
  readonly socket: WebSocket;
  #waiters: { matches: (m: Message) => boolean; resolve: (m: Message) => void }[] = [];

  private constructor(port: number, contract: { check(v: unknown): boolean; paths(v: unknown): string[] } | null, options: WebSocket.ClientOptions) {
    this.socket = new WebSocket(`ws://127.0.0.1:${port}`, options);
    this.closed = new Promise((resolve) => { this.socket.once('close', resolve); });
    this.socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString());
      if (contract && !contract.check(message)) throw new Error(`Hors contrat ${message.t} : ${contract.paths(message)}`);
      this.messages.push(message);
      this.#waiters = this.#waiters.filter((w) => { if (!w.matches(message)) return true; w.resolve(message); return false; });
    });
  }

  static async open(port: number, audience: 'tablet' | 'player' | 'any' = 'any', options: WebSocket.ClientOptions = {}) {
    const client = new Client(port, audience === 'tablet' ? onTablet : audience === 'player' ? onPlayer : null, options);
    await new Promise((resolve, reject) => { client.socket.once('open', resolve); client.socket.once('error', reject); });
    return client;
  }

  send(message: object): void { this.socket.send(JSON.stringify(message)); }
  sendRaw(text: string): void { this.socket.send(text); }

  /** Message déjà reçu depuis `from`, ou prochain, qui convient. */
  wait(matches: (m: Message) => boolean, from = 0): Promise<Message> {
    const found = this.messages.slice(from).find(matches);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Rien reçu. Derniers : ${this.messages.slice(-3).map((m) => m.t + ':' + (m.phase ?? m.code ?? '')).join(' ')}`)), 3000);
      this.#waiters.push({ matches, resolve: (m) => { clearTimeout(timer); resolve(m); } });
    });
  }
  async table(phase: string, from = 0): Promise<TabletTable> {
    return await this.wait((m) => m.t === 'table' && m.phase === phase, from) as TabletTable;
  }
  /** Appuie sur le bouton du jour jusqu'à cette étape. */
  async reach(phase: string): Promise<TabletTable> {
    let turn = (this.messages.findLast((m) => m.t === 'table')?.turn ?? 1) - 1;
    for (;;) {
      const seen = await this.wait((m) => m.t === 'table' && m.turn > turn && (m.phase === phase || (m.next && !m.paused)));
      if (seen.phase === phase) return seen as TabletTable;
      turn = seen.turn;
      this.send({ t: 'advance', turn, stage: null });
    }
  }
  async personal(phase: string, from = 0): Promise<Extract<Personal, { role: unknown }>> {
    return await this.wait((m) => m.t === 'personal' && m.table.phase === phase, from) as never;
  }

  async ok(message: object, type: string): Promise<Message> {
    const from = this.messages.length;
    this.send(message);
    const reply = await this.wait((m) => m.t === type || m.t === 'error', from);
    assert.equal(reply.t, type, JSON.stringify(reply));
    return reply;
  }
  async refused(message: object, code: string): Promise<void> {
    const from = this.messages.length;
    this.send(message);
    const reply = await this.wait((m) => m.t === 'error', from);
    assert.equal(reply.code, code, `${JSON.stringify(message)} → ${reply.message}`);
  }
  /** Ferme la page. Un code ordinaire coupe seulement la connexion, comme un téléphone qui se verrouille. */
  async close(code = PAGE_CLOSED): Promise<void> { this.socket.close(code); await this.closed; }
}

/** Attend que le serveur ait vu ce téléphone partir : sa page se ferme parfois avant qu'il l'apprenne. */
export async function gone({ rooms }: Awaited<ReturnType<typeof serve>>['app'], id: string): Promise<void> {
  for (let tries = 0; rooms.all()[0]!.players.get(id)!.connection !== null; tries++) {
    assert.ok(tries < 300, 'le serveur croit ce téléphone encore là');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** Table ouverte et téléphones assis. Avec le tirage fixe, la première place est le loup. */
export async function seat(port: number, config: GameSetup = setup) {
  const tablet = await Client.open(port, 'tablet');
  const room = await tablet.ok({ t: 'create', ...V, config }, 'display');
  const phones: (Client & { seat: Message })[] = [];
  for (let i = 0; i < config.expected; i++) {
    const phone = await Client.open(port, 'player');
    const joined = await phone.ok({ t: 'join', ...V, code: room.code, name: `Nom${i}` }, 'joined');
    phones.push(Object.assign(phone, { seat: joined }));
  }
  tablet.send({ t: 'advance', turn: 1, stage: null });
  await tablet.table('CARDS');
  return { tablet, room, phones };
}
export async function readyAll(phones: Client[]): Promise<void> {
  for (const phone of phones) {
    const { table } = await phone.personal('CARDS');
    phone.send({ t: 'act', turn: table.turn, kind: 'ready' });
  }
}
