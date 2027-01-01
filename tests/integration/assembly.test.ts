import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.ts';
import { Client, V, pages, readyAll, seat, serve, setup } from '../support/client.ts';

describe('Assemblage', () => {
  it('derrière un proxy, le QR suit le protocole et l’hôte publics', async (t) => {
    const { port } = await serve(t);
    const tablet = await Client.open(port, 'tablet', { headers: { host: 'jeu.test', 'x-forwarded-proto': 'https' } });
    const { joinUrl, code } = await tablet.ok({ t: 'create', ...V, config: setup }, 'display');
    assert.equal(joinUrl, `https://jeu.test/join?code=${code}`);
  });

  it('un geste nocturne sur la tablette n’envoie rien aux téléphones', async (t) => {
    const { port, app } = await serve(t);
    const { tablet, phones } = await seat(port);
    await readyAll(phones);
    const { turn } = await tablet.wait((m) => m.panel?.stage === 'calling');
    await phones[0]!.ok({ t: 'ping' }, 'pong');
    const [{ game }] = app.rooms.all() as [ReturnType<typeof app.rooms.all>[number]];
    const before = phones.map((p) => p.messages.length);
    await tablet.ok({ t: 'night_input', turn, kind: 'spoken' }, 'table');
    await tablet.ok({ t: 'night_input', turn, kind: 'wake' }, 'table');
    assert.equal(game.state.current?.stage, 'acting');
    for (const phone of phones) await phone.ok({ t: 'ping' }, 'pong');
    assert.deepEqual(phones.map((p, i) => p.messages.length - before[i]!), phones.map(() => 1), 'le pong seulement');
    const { kind, targets } = (await tablet.wait((m) => m.panel?.stage === 'acting')).panel;
    await tablet.ok({ t: 'night_input', turn, kind, target: targets[0] }, 'table');
    const [first, ...others] = await Promise.all(phones.map((p) => p.wait((m) => m.table?.calls?.some((call: { status: string }) => call.status === 'answered'))));
    assert.deepEqual(Object.keys(first!.table).sort(), ['calls', 'night', 'phase', 'turn'], 'ni nom ni choix');
    for (const other of others) assert.deepEqual(other, first, 'le même suivi pour tout le monde');
  });

  it('une panne interne répond INTERNAL sans détail, et le journal ne cite pas la commande', async (t) => {
    const logs: string[] = [];
    const { port, app } = await serve(t, { pace: 1, log: (...d) => logs.push(d.map(String).join(' ')) });
    const { room } = await seat(port);
    const key = room.tabletKey;
    app.rooms.find = () => { throw new Error('panne simulée'); };
    const client = await Client.open(port);
    await client.refused({ t: 'watch', ...V, code: room.code, tabletKey: key }, 'INTERNAL');
    assert.doesNotMatch(JSON.stringify(client.messages), /panne/);
    assert.match(logs.join(), /panne simulée/);
    assert.ok(!logs.join().includes(key));
  });

  it('une table en panne n’arrête ni l’horloge des autres ni le serveur', async (t) => {
    const logs: string[] = [];
    const { port, app } = await serve(t, { log: (...d) => logs.push(d.map(String).join(' ')) });
    const broken = await seat(port);
    app.rooms.all()[0]!.game.tick = () => { throw new Error('panne simulée'); };
    const { tablet, phones } = await seat(port);
    await readyAll(phones);
    await tablet.wait((m) => m.panel?.stage === 'calling');
    assert.match(logs.join(), /panne simulée/);
    await broken.tablet.ok({ t: 'ping' }, 'pong');
  });

  it('un écran remplacé ne reprend pas la table pendant sa fermeture', async (t) => {
    const { port, app } = await serve(t, { pace: 1 });
    const { tablet, room } = await seat(port);
    const watch = { t: 'watch', ...V, code: room.code, tabletKey: room.tabletKey };
    const second = await Client.open(port, 'tablet');
    // Envois sans attendre : ils arrivent pendant l'échange de fermeture.
    second.send(watch);
    const insist = setInterval(() => { if (tablet.socket.readyState <= 1) tablet.send(watch); }, 1);
    assert.equal(await tablet.closed, 4000);
    clearInterval(insist);
    await second.ok({ t: 'ping' }, 'pong');
    assert.notEqual(app.rooms.all()[0]!.tablet, null);
  });

  it('réglages par défaut : l’horloge avance et une table quittée reste ouverte', async (t) => {
    const app = createApp({ pagesDir: pages(), random: () => 0.999, pace: 0.01 });
    const port = await app.listen(0, '127.0.0.1');
    t.after(() => app.close());
    const { tablet, phones } = await seat(port);
    await readyAll(phones);
    await tablet.wait((m) => m.phase === 'NIGHT' && m.panel.stage === 'calling');
    await Promise.all([tablet, ...phones].map((screen) => screen.close()));
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal(app.rooms.size, 1);
  });

  it('port occupé : l’erreur revient à celui qui démarre', async (t) => {
    const holder = createServer().listen(0, '127.0.0.1');
    await once(holder, 'listening');
    t.after(() => { holder.close(); });
    const app = createApp({ pagesDir: pages() });
    await assert.rejects(app.listen((holder.address() as AddressInfo).port, '127.0.0.1'), /EADDRINUSE/);
    await app.close().catch(() => {});
  });
});
