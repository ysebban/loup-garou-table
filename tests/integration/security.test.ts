import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { describe, it } from 'node:test';
import type { WebSocket } from 'ws';
import { TabletChannel } from '../../src/channels.ts';
import { Connection, outlet } from '../../src/transport/connection.ts';
import { samples } from '../contracts/samples.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';
import { Client, V, readyAll, seat, serve, setup } from '../support/client.ts';

describe('Contrat appliqué sur le réseau', () => {
  it('toute commande avec un champ inconnu, absent ou mal typé est refusée', async (t) => {
    const { port } = await serve(t);
    const { tablet, phones } = await seat(port);
    const free = await Client.open(port);
    const senders: Record<string, Client> = {
      Create: free, Watch: free, Join: free, Act: phones[0]!, NightInput: tablet, Narrate: tablet,
    };
    for (const [name, sender] of Object.entries(senders)) {
      for (const message of samples[name as 'Act'].samples as Record<string, unknown>[]) {
        await sender.refused({ ...message, intrus: 1 }, 'BAD_MESSAGE');
        for (const key of Object.keys(message)) {
          if (key === 't' || key === 'v') continue;
          const code = key === 'config' ? 'BAD_CONFIG' : 'BAD_MESSAGE';
          const { [key]: _, ...without } = message;
          // Un `config` absent est une erreur à la racine du message.
          await sender.refused(without, 'BAD_MESSAGE');
          await sender.refused({ ...message, [key]: { faux: true } }, code);
        }
        // 40 messages par seconde au plus.
        await new Promise((resolve) => setTimeout(resolve, 260));
      }
    }
  });

  it('réglages invalides', async (t) => {
    const { port } = await serve(t);
    const client = await Client.open(port);
    for (const bad of [{ expected: 2 }, { expected: 31 }, { expected: '5' }, { wolves: 0 }, { tie: 'random' }, { voteSeconds: 60 },
      { reveal: true }, { debate: 90 }, { roles: ['absent'] }, { roles: ['cupidon', 'cupidon'] }, { simulation: true }]) {
      await client.refused({ t: 'create', ...V, config: { ...setup, ...bad } }, 'BAD_CONFIG');
    }
    await client.refused({ t: 'create', ...V, config: { ...setup, wolves: 3 } }, 'TOO_MANY_WOLVES');
  });

  it('un ancien onglet reçoit une consigne qu’il sait afficher', async (t) => {
    const { port } = await serve(t);
    const old = await Client.open(port);
    for (const message of [{ t: 'create', config: setup }, { t: 'watch', code: 'ABCD', tabletKey: null }, { t: 'join', code: 'ABCD', name: 'Ana' }]) {
      await old.refused(message, 'BAD_VERSION');
    }
    assert.match(old.messages[0]!.message, /Rechargez la page/);
  });

  it('un message sortant hors contrat est bloqué, et le journal ne cite pas la valeur', () => {
    const sent: string[] = [];
    const logs: string[] = [];
    const socket = { readyState: 1, OPEN: 1, send: (text: string) => sent.push(text) } as unknown as WebSocket;
    const connection = new Connection(1, socket, { host: '', secure: false }, (...d) => logs.push(d.join(' ')));
    const [table] = samples.TabletTable.samples;
    const channel = outlet('tablette', TabletChannel);
    connection.send(channel, { ...table!, role: 'loup-garou' } as never);
    assert.deepEqual(sent.map((m) => JSON.parse(m).code), ['INTERNAL']);
    assert.ok(!(sent.join() + logs.join()).includes('loup-garou'));
    assert.match(logs.join(), /\/role/);
    connection.send(channel, table!);
    assert.equal(sent.length, 2);
  });
});

describe('Droits', () => {
  it('chaque commande reste réservée à son écran', async (t) => {
    const { port } = await serve(t, { pace: 1 });
    const { tablet, room, phones } = await seat(port);
    const { turn } = await tablet.table('CARDS');
    const outsider = await Client.open(port);
    for (const type of ['mark_dead', 'deal', 'admin_resume', 'simulate', 'createTest', 'constructor']) {
      await tablet.refused({ t: type }, 'BAD_TYPE');
      await outsider.refused({ t: type, ...V }, 'BAD_TYPE');
    }
    await tablet.refused({ t: 'act', turn, kind: 'ready' }, 'NOT_PLAYER');
    await phones[0]!.refused({ t: 'narrate', turn }, 'NOT_DISPLAY');
    await phones[0]!.refused({ t: 'night_input', turn, kind: 'wake' }, 'NOT_DISPLAY');
    await phones[0]!.refused({ t: 'act', turn: turn - 1, kind: 'ready' }, 'STALE');
    await outsider.refused({ t: 'act', turn, kind: 'ready' }, 'NOT_BOUND');
    await outsider.refused({ t: 'watch', ...V, code: room.code, tabletKey: phones[0]!.seat.token }, 'NOT_DISPLAY');
    await outsider.refused({ t: 'join', ...V, code: room.code, token: room.tabletKey }, 'BAD_TOKEN');
    await tablet.refused({ t: 'create', ...V, config: setup }, 'ALREADY_BOUND');
    await phones[0]!.refused({ t: 'join', ...V, code: room.code, name: 'Double' }, 'ALREADY_BOUND');
  });

  it('aucun secret dans les messages d’une partie, hors carte personnelle et saisie de nuit', async (t) => {
    const { port, app } = await serve(t);
    const { tablet, room, phones } = await seat(port, { ...setup, expected: 7, wolves: 2, roles: ['voyante', 'cupidon'] });
    await readyAll(phones);
    await tablet.reach('VOTE');
    const tokens = app.rooms.all()[0]!.players.all().map((p) => p.token);
    for (const message of tablet.messages) {
      const text = JSON.stringify(message);
      assert.ok(tokens.every((token) => !text.includes(token)));
      if (message.t !== 'display') assert.ok(!text.includes(room.tabletKey));
      if (message.panel?.stage !== 'vision') assert.ok(!text.includes('"role"'));
    }
    for (const phone of phones) {
      const text = JSON.stringify(phone.messages.filter((m) => m.t === 'personal'));
      assert.ok(tokens.every((token) => !text.includes(token)) && !text.includes(room.tabletKey));
      for (const m of phone.messages.filter((x) => x.table?.phase === 'NIGHT')) assert.deepEqual(Object.keys(m), ['t', 'table']);
      const roles = new Set(phone.messages.map((m) => m.role).filter(Boolean));
      assert.equal(roles.size, 1);
    }
  });
});

describe('Robustesse', () => {
  it('JSON invalide, message trop gros ou trop fréquent, origine étrangère', async (t) => {
    const { port } = await serve(t, { publicUrl: 'https://jeu.test' });
    const client = await Client.open(port, 'any', { origin: 'https://jeu.test' });
    for (const raw of ['{', 'null', '42']) {
      const from = client.messages.length;
      client.sendRaw(raw);
      assert.equal((await client.wait((m) => m.t === 'error', from)).code, 'BAD_JSON');
    }
    client.sendRaw('x'.repeat(5000));
    assert.equal(await client.closed, 1009);
    const flood = await Client.open(port);
    // 81 messages répartis sur deux secondes au plus : l'une des deux dépasse 40.
    for (let i = 0; i < 81; i++) flood.send({ t: 'ping' });
    // Sous forte charge, macOS n'annonce la coupure qu'au prochain envoi.
    const nudge = setInterval(() => flood.send({ t: 'ping' }), 100);
    assert.equal(await flood.closed, 1006);
    clearInterval(nudge);
    await assert.rejects(Client.open(port, 'any', { origin: 'https://ailleurs.test' }), /401/);
    await (await Client.open(port)).ok({ t: 'ping' }, 'pong');
  });

  it('un téléphone verrouillé perd sa connexion, pas sa présence', async (t) => {
    const { port, app } = await serve(t, { pace: 1, heartbeatMs: 300 });
    const { tablet, phones } = await seat(port);
    const [asleep] = phones;
    (asleep!.socket as unknown as { _autoPong: boolean })._autoPong = false;
    const before = tablet.messages.length;
    const player = app.rooms.all()[0]!.players.byName('Nom0')!;
    const seen = await tablet.wait((m) => m.t === 'table' && player.connection === null, before);
    assert.ok(seen.players.every((p: any) => p.online));
    assert.equal(seen.paused, false, 'la table continue sans lui');
  });
});

describe('HTTP', () => {
  it('pages, en-têtes, santé et adresses inconnues', async (t) => {
    const { port, url } = await serve(t, { release: 'essai' });
    const get = async (path: string) => {
      const [response] = await once(http.get({ host: '127.0.0.1', port, path }), 'response') as [http.IncomingMessage];
      let body = '';
      for await (const chunk of response) body += chunk;
      return { status: response.statusCode, type: response.headers['content-type'], cache: response.headers['cache-control'], body };
    };
    const pages = { '/': 'table', '/mj': 'table', '/mj.html': 'table', '/?code=': 'table', '/?code=ABCD': 'player', '/join': 'player', '/join?code=ABCD': 'player', '/index.html': 'player' };
    for (const [path, page] of Object.entries(pages)) {
      const { status, type, cache, body } = await get(path);
      assert.deepEqual([status, body, type, cache], [200, `${page}.html`, 'text/html; charset=utf-8', 'no-cache'], path);
    }
    for (const path of ['/absent', '/../src/main.ts', '/..%2fsrc%2fmain.ts', '/%00', '/%zz', '//', '/admin', '/admin/']) {
      assert.equal((await get(path)).status, 404, path);
    }
    assert.deepEqual(await (await fetch(`${url}/health`)).json(), { ok: true, games: 0, release: 'essai', protocol: PROTOCOL });
  });
});
