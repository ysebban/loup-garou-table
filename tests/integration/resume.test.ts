import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createConnection } from 'node:net';
import { describe, it } from 'node:test';
import { Client, V, readyAll, seat, serve, setup } from '../support/client.ts';

describe('Reprise', () => {
  it('la page du maître se recharge à chaque étape et retrouve le même écran', async (t) => {
    const { port, app } = await serve(t, { pace: 0.02 });
    const table = await seat(port, { ...setup, roles: ['voyante'], reveal: true });
    const { room, phones } = table;
    let { tablet } = table;
    const game = app.rooms.all()[0]!.game;
    const phases = new Set<string>();

    /** Ferme la page, la rouvre avec la clé de l'onglet et compare les deux écrans. */
    async function reload() {
      const before = tablet.messages.findLast((m) => m.t === 'table')!;
      await tablet.close();
      tablet = await Client.open(port, 'tablet');
      const display = await tablet.ok({ t: 'watch', ...V, code: room.code, tabletKey: room.tabletKey }, 'display');
      assert.equal(display.joinUrl, room.joinUrl);
      const after = await tablet.wait((m) => m.t === 'table');
      if (after.turn === before.turn && after.panel?.stage === before.panel?.stage) {
        assert.deepEqual({ ...after, seconds: 0, players: 0 }, { ...before, seconds: 0, players: 0 });
      }
      phases.add(after.phase === 'NIGHT' ? `NIGHT ${after.panel.stage}` : after.phase);
      assert.equal(after.paused, false);
      return after;
    }

    await reload();
    await readyAll(phones);
    const night = async (kind: string, more = {}) => {
      const { turn } = await reload();
      await tablet.ok({ t: 'night_input', turn, kind, ...more }, 'table');
    };
    const stage = (step: string, name: string) => tablet.wait(() => game.state.current?.step === step && game.state.current.stage === name);
    await stage('voyante', 'calling');
    await night('spoken');
    await night('wake');
    await night('voyante', { target: phones[0]!.seat.id });
    // À vitesse ×50, la vision ne durerait que 120 ms pendant la reconnexion.
    // On teste ici la reprise, la durée de six secondes est vérifiée dans game.test.ts.
    game.startTimer(100);
    const vision = await reload();
    assert.equal(vision.panel.stage, 'vision');
    await tablet.ok({ t: 'night_input', turn: vision.turn, kind: 'hide' }, 'table');
    await stage('loups', 'waiting');
    await night('wake');
    await night('loups', { target: phones[4]!.seat.id });
    await tablet.table('REPORT');
    const report = await reload();
    if (report.phase === 'REPORT') assert.equal(report.revealed.length, 1);
    await tablet.reach('DEBATE');
    await reload();
    await tablet.reach('VOTE');
    const vote = await reload();
    for (const phone of phones.slice(0, 4)) {
      phone.send({ t: 'act', turn: vote.turn, kind: 'vote', target: phones[phone === phones[0] ? 1 : 0]!.seat.id });
    }
    await tablet.reach('ENDED');
    await reload();
    for (const seen of ['CARDS', 'NIGHT calling', 'NIGHT waiting', 'NIGHT acting', 'NIGHT vision', 'REPORT', 'DEBATE', 'VOTE', 'ENDED']) {
      assert.ok(phases.has(seen), `rechargement manquant : ${seen} (vus : ${[...phases].join(', ')})`);
    }
  });

  it('une seconde tablette avec la clé remplace la première, un second onglet joueur aussi', async (t) => {
    const { port } = await serve(t, { pace: 1 });
    const { tablet, room, phones } = await seat(port);
    const second = await Client.open(port, 'tablet');
    await second.ok({ t: 'watch', ...V, code: room.code, tabletKey: room.tabletKey }, 'display');
    assert.equal(await tablet.closed, 4000);
    const { turn } = await second.table('CARDS');
    const phone = await Client.open(port, 'player');
    await phone.ok({ t: 'join', ...V, code: room.code.toLowerCase(), token: phones[0]!.seat.token }, 'joined');
    assert.equal(await phones[0]!.closed, 4000);
    await phone.ok({ t: 'act', turn, kind: 'ready' }, 'personal');
    assert.ok((await second.wait((m) => m.ready === 1)).players.every((p: any) => p.online));
  });

  it('PERTE ASSUMÉE : un redémarrage efface les tables, et chaque écran l’apprend clairement', async (t) => {
    const first = await serve(t, { pace: 1 });
    const { tablet, room, phones } = await seat(first.port);
    await first.stop();
    assert.equal(await tablet.closed, 1012);
    assert.equal(await phones[0]!.closed, 1012);
    const { port } = await serve(t, { port: first.port });
    const screen = await Client.open(port);
    await screen.refused({ t: 'watch', ...V, code: room.code, tabletKey: room.tabletKey }, 'NO_GAME');
    await screen.refused({ t: 'join', ...V, code: room.code, token: phones[0]!.seat.token }, 'NO_GAME');
    assert.match(screen.messages[0]!.message, /serveur a redémarré/);
  });

  it('une table sans aucune connexion disparaît après le délai, pas avant', async (t) => {
    const { port, app } = await serve(t, { emptyRoomMs: 150 });
    const tablet = await Client.open(port, 'tablet');
    const room = await tablet.ok({ t: 'create', ...V, config: setup }, 'display');
    await tablet.close();
    const back = await Client.open(port, 'tablet');
    await back.ok({ t: 'watch', ...V, code: room.code, tabletKey: room.tabletKey }, 'display');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(app.rooms.size, 1);
    await back.close();
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(app.rooms.size, 0);
  });
});

it('une requête jamais terminée ne retient pas l’arrêt', async (t) => {
  const { port, stop } = await serve(t);
  const stalled = createConnection(port, '127.0.0.1');
  stalled.on('error', () => {});
  await once(stalled, 'connect');
  stalled.write('GET / HTTP/1.1\r\n');
  await new Promise((resolve) => setTimeout(resolve, 50));
  const started = Date.now();
  await stop();
  assert.ok(Date.now() - started < 3000);
});
