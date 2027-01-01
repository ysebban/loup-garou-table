import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createConnection } from 'node:net';
import { describe, it } from 'node:test';
import { Client, V, gone, readyAll, seat, serve, setup } from '../support/client.ts';

describe('Reprise', () => {
  it('la page du maître se recharge à chaque étape et retrouve le même écran', async (t) => {
    const { port, app } = await serve(t, { pace: 0.02 });
    const table = await seat(port, { ...setup, roles: ['voyante'] });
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

describe('Reprise depuis un autre navigateur', () => {
  it('le même pseudo attend l’accord de la tablette, puis l’ancien navigateur perd la place', async (t) => {
    const { port, app } = await serve(t, { pace: 1 });
    const { tablet, room, phones } = await seat(port);
    const [lost] = phones;
    const ask = { t: 'join', ...V, code: room.code, name: ' nom0' };
    const other = await Client.open(port, 'player');
    await other.refused(ask, 'NAME_TAKEN');
    await other.refused({ ...ask, name: 'Inconnu' }, 'STARTED');
    await lost!.close(1000);
    await gone(app, lost!.seat.id);
    await other.ok(ask, 'claiming');
    const { seats } = await tablet.wait((m) => m.t === 'claims' && m.seats.length === 1);
    const [{ claim }] = seats;
    assert.deepEqual(seats, [{ id: lost!.seat.id, claim, name: 'Nom0' }]);
    await other.refused({ t: 'create', ...V, config: setup }, 'ALREADY_BOUND');
    assert.ok(!other.messages.some((m) => m.t === 'personal'), 'rien de la partie avant l’accord');

    await phones[1]!.refused({ t: 'admit', id: lost!.seat.id, claim, accept: true }, 'NOT_DISPLAY');
    tablet.send({ t: 'admit', id: lost!.seat.id, claim, accept: false });
    await other.wait((m) => m.t === 'error' && m.code === 'REFUSED');
    await tablet.refused({ t: 'admit', id: lost!.seat.id, claim, accept: true }, 'STALE');

    const again = await other.ok(ask, 'claiming');
    assert.notEqual(again.claim, claim);
    await tablet.refused({ t: 'admit', id: lost!.seat.id, claim, accept: true }, 'STALE');
    await other.refused({ ...ask, code: 'ZZZZ' }, 'NO_GAME');
    await tablet.refused({ t: 'admit', id: lost!.seat.id, claim: again.claim, accept: true }, 'STALE');
    const last = await other.ok(ask, 'claiming');
    tablet.send({ t: 'admit', id: lost!.seat.id, claim: last.claim, accept: true });
    const joined = await other.wait((m) => m.t === 'joined');
    assert.equal(joined.id, lost!.seat.id);
    assert.equal((await other.personal('CARDS')).role, 'loup-garou');
    const old = await Client.open(port, 'player');
    await old.refused({ t: 'join', ...V, code: room.code, token: lost!.seat.token }, 'BAD_TOKEN');
  });

  it('la demande tombe si le premier téléphone revient, si un autre demande, ou si elle est abandonnée', async (t) => {
    const { port, app } = await serve(t, { pace: 1 });
    const { tablet, room, phones } = await seat(port);
    const [lost] = phones;
    const ask = { t: 'join', ...V, code: room.code, name: 'Nom0' };
    await lost!.close();
    await gone(app, lost!.seat.id);
    const [first, second] = [await Client.open(port, 'player'), await Client.open(port, 'player')];
    await first.ok(ask, 'claiming');
    await second.ok(ask, 'claiming');
    await first.wait((m) => m.t === 'error' && m.code === 'REFUSED');
    const { seats: [stale] } = tablet.messages.find((m) => m.t === 'claims' && m.seats.length)!;
    await tablet.refused({ t: 'admit', id: stale.id, claim: stale.claim, accept: true }, 'STALE');
    // La tablette retrouve la demande après un rechargement.
    await tablet.close();
    const again = await Client.open(port, 'tablet');
    await again.ok({ t: 'watch', ...V, code: room.code, tabletKey: room.tabletKey }, 'claims');
    const back = await Client.open(port, 'player');
    await back.ok({ t: 'join', ...V, code: room.code, token: lost!.seat.token }, 'joined');
    await second.wait((m) => m.t === 'error' && m.code === 'REFUSED');
    await back.close();
    await gone(app, lost!.seat.id);
    await first.ok(ask, 'claiming');
    await first.close();
    await again.wait((m) => m.t === 'claims' && !m.seats.length, again.messages.length - 1);
    assert.equal(app.rooms.all()[0]!.claims.size, 0);
  });

  it('une table supprimée le dit au téléphone qui attendait', async (t) => {
    const { port, app } = await serve(t, { pace: 1, emptyRoomMs: 150 });
    const tablet = await Client.open(port, 'tablet');
    const { code } = await tablet.ok({ t: 'create', ...V, config: setup }, 'display');
    const first = await Client.open(port, 'player');
    const { id } = await first.ok({ t: 'join', ...V, code, name: 'Ana' }, 'joined');
    await first.close();
    await gone(app, id);
    const other = await Client.open(port, 'player');
    await other.ok({ t: 'join', ...V, code, name: 'Ana' }, 'claiming');
    await tablet.close();
    await other.wait((m) => m.t === 'error' && m.code === 'NO_GAME');
  });
});

it('retiré du salon, un téléphone libère sa place et peut revenir', async (t) => {
  const { port } = await serve(t, { pace: 1 });
  const tablet = await Client.open(port, 'tablet');
  const { code } = await tablet.ok({ t: 'create', ...V, config: { ...setup, roles: ['voyante'] } }, 'display');
  const phone = await Client.open(port, 'player');
  const ask = { t: 'join', ...V, code, name: 'Ana' };
  const { id } = await phone.ok(ask, 'joined');
  await phone.refused({ t: 'remove', id }, 'NOT_DISPLAY');
  tablet.send({ t: 'remove', id });
  await phone.wait((m) => m.t === 'error' && m.code === 'REMOVED');
  await tablet.refused({ t: 'remove', id }, 'BAD_PLAYER');
  await phone.ok(ask, 'joined');
  tablet.send({ t: 'compose', expected: 6, wolves: 2, roles: [] });
  await tablet.wait((m) => m.t === 'table' && m.expected === 6 && !m.roles.length);
  await tablet.refused({ t: 'compose', expected: 4, wolves: 2, roles: [] }, 'TOO_MANY_WOLVES');
});
