import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import type { AppOptions } from '../app.ts';
import { SPECIAL_ROLES } from '../game/game.model.ts';
import { joinRoom, leaveRoom, openRoom, takeTablet } from '../room/room.core.ts';
import { RoomRepository } from '../room/room.repository.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import { validator } from '../shared/validate.ts';
import { Client, V, pages, serve, setup } from '../../tests/support/client.ts';
import { seeded } from '../../tests/support/table.ts';
import { Robots } from './robots.core.ts';
import { testEdition, testUrl } from './test-mode.edition.ts';
import { TestTable } from './test-mode.messages.ts';

const contract = validator(TestTable);
const instance = (key: string | null = null): Partial<AppOptions> => ({
  edition: testEdition(key && createHash('sha256').update(key).digest('hex')), pace: 1, pagesDir: pages(),
});

/** Table de robots, avec une horloge que le test fait avancer. */
function table(seed: number, config: Partial<typeof setup>) {
  const clock = { now: 1000 };
  const random = seeded(seed);
  const room = openRoom({ rooms: new RoomRepository(), now: () => clock.now, random, pace: 1 }, { ...setup, ...config });
  takeTablet(room, 1, room.tabletKey);
  return { clock, room, robots: new Robots(random) };
}

describe('Mode test', () => {
  for (const phones of [false, true]) {
    it(`des robots seuls finissent la partie, nuit sur ${phones ? 'les téléphones' : 'la tablette'}`, () => {
      const winners = new Set<string>();
      for (let seed = 1; seed <= 60; seed++) {
        const { clock, room, robots } = table(seed, {
          expected: 18, wolves: 2, roles: [...SPECIAL_ROLES], phones, electMayor: seed % 2 === 0, tie: seed % 3 ? 'runoff' : 'none',
        });
        const { game } = room;
        robots.fill(room);
        for (let step = 0; game.state.phase !== 'ENDED'; step++) {
          assert.ok(step < 20_000, `partie ${seed} bloquée : ${game.state.phase} ${game.state.current?.step} ${game.state.current?.stage}`);
          clock.now += 250;
          game.tick();
          robots.play(room);
          if (game.next && game.state.phase !== 'VOTE') game.advance(game.state.turn, null);
        }
        winners.add(game.state.winner!);
      }
      assert.ok(winners.size >= 3, [...winners].join());
    });
  }

  it('un robot dont on prend les commandes attend qu’on le rende, même déconnecté', () => {
    const { clock, room, robots } = table(1, {});
    robots.fill(room);
    const [first] = robots.of(room);
    robots.hold(room, first!.id, true);
    joinRoom(room, 7, { t: 'join', v: PROTOCOL, code: room.code, token: first!.token });
    room.game.advance(1, null);
    const play = () => { for (let i = 0; i < 40; i++) { clock.now += 2000; robots.play(room); } };
    play();
    leaveRoom(room, 7);
    play();
    assert.equal(room.game.state.phase, 'CARDS');
    assert.deepEqual(room.players.all().filter((p) => !p.ready), [first]);
    joinRoom(room, 8, { t: 'join', v: PROTOCOL, code: room.code, token: first!.token });
    const { token } = first!;
    assert.equal(robots.hold(room, first!.id, false), 8, 'son ancien écran est à couper');
    assert.throws(() => joinRoom(room, 9, { t: 'join', v: PROTOCOL, code: room.code, token }), /place/i);
    play();
    assert.equal(first!.online, true);
    assert.equal(room.game.state.phase, 'NIGHT');
  });

  it('une place transférée à un téléphone ne livre plus son rôle ni son jeton à la tablette de test', async (t) => {
    const { port } = await serve(t, { ...instance(), tickMs: 60_000 });
    const tablet = await Client.open(port);
    const { code } = await tablet.ok({ t: 'create_test', ...V, key: '', config: setup }, 'display');
    await tablet.wait((m) => m.t === 'test_table');
    const filled = await tablet.ok({ t: 'drive', turn: 1, stage: null, kind: 'fill' }, 'test_table');
    const { id } = filled.robots[0];
    await tablet.ok({ t: 'drive', kind: 'take', id }, 'test_table');
    const phone = await Client.open(port, 'player');
    const { claim } = await phone.ok({ t: 'join', ...V, code, name: 'Robot 1' }, 'claiming');
    const after = await tablet.ok({ t: 'admit', id, claim, accept: true }, 'test_table');
    const { token } = await phone.wait((m) => m.t === 'joined');
    assert.ok(!JSON.stringify(after).includes(token));
    assert.ok(!(after.robots as TestTable['robots']).some((robot) => robot.id === id));
    await tablet.refused({ t: 'drive', kind: 'take', id }, 'BAD_PLAYER');
  });

  it('une vraie personne rejoint les robots, qui n’agissent jamais pour elle', async (t) => {
    const { port } = await serve(t, instance());
    const tablet = await Client.open(port);
    const { code, joinUrl } = await tablet.ok({ t: 'create_test', ...V, key: '', config: setup }, 'display');
    assert.match(joinUrl, /\/admin\/join\?code=/);
    const phone = await Client.open(port, 'player');
    const { id, token } = await phone.ok({ t: 'join', ...V, code, name: 'Ana' }, 'joined');
    const { table: { turn } } = await tablet.wait((m) => m.t === 'test_table' && m.table.players.length === 1);
    await tablet.ok({ t: 'drive', turn, stage: null, kind: 'fill' }, 'test_table');
    await tablet.ok({ t: 'advance', turn, stage: null }, 'test_table');
    const waiting = await tablet.wait((m) => m.table?.phase === 'CARDS' && m.table.ready >= 1);
    assert.ok(contract.check(waiting), String(contract.paths(waiting)));
    assert.equal(waiting.robots.length, 4);
    assert.ok((waiting.robots as TestTable['robots']).every((robot) => robot.id !== id && robot.role));
    assert.ok(!JSON.stringify(tablet.messages).includes(token), 'le jeton d’une vraie personne ne sort pas');
    assert.equal((await phone.personal('CARDS')).action?.kind, 'ready');
  });

  for (const phones of [false, true]) it(`« Fin du délai » vaut pour le stade en cours, pas pour le suivant, ${phones ? 'au téléphone' : 'sur tablette'}`, async (t) => {
    const { port, app } = await serve(t, { ...instance(), tickMs: 60_000 });
    const tablet = await Client.open(port);
    await tablet.ok({ t: 'create_test', ...V, key: '', config: { ...setup, phones } }, 'display');
    await tablet.wait((m) => m.t === 'test_table');
    await tablet.ok({ t: 'drive', turn: 1, stage: null, kind: 'fill' }, 'test_table');
    await tablet.ok({ t: 'advance', turn: 1, stage: null }, 'test_table');
    const { game, players } = app.rooms.all()[0]!;
    for (const player of players.all()) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
    const late = (stage: string) => ({ t: 'drive', turn: game.state.turn, stage, kind: 'expire' });
    await tablet.ok(late('rest'), 'test_table');
    await tablet.ok(late('calling'), 'test_table');
    if (!phones) await tablet.ok({ t: 'night_input', turn: game.state.turn, kind: 'wake' }, 'test_table');
    await tablet.refused(late(phones ? 'calling' : 'waiting'), 'STALE');
    assert.equal(tablet.messages.findLast((m) => m.t === 'test_table')!.stage, 'acting');
    await tablet.ok(late('acting'), 'test_table');
    assert.equal(game.state.current?.stage, 'covered');
  });

  it('la clé du lien secret est demandée pour ouvrir une table, pas pour rejoindre', async (t) => {
    const { port } = await serve(t, instance('sésame'));
    const visitor = await Client.open(port);
    await visitor.refused({ t: 'create', ...V, config: setup }, 'BAD_TYPE');
    await visitor.refused({ t: 'create_test', ...V, key: 'faux', config: setup }, 'FORBIDDEN');
    const { code } = await visitor.ok({ t: 'create_test', ...V, key: 'sésame', config: setup }, 'display');
    const phone = await Client.open(port, 'player');
    await phone.ok({ t: 'join', ...V, code, name: 'Ana' }, 'joined');
    await phone.refused({ t: 'drive', turn: 1, stage: null, kind: 'fill' }, 'NOT_DISPLAY');
  });

  it('l’adresse annoncée accepte PUBLIC_URL avec ou sans /admin', () => {
    for (const base of ['https://jeu.test', 'https://jeu.test/', 'https://jeu.test/admin', 'https://jeu.test/admin/']) {
      assert.equal(testUrl(base), 'https://jeu.test/admin');
    }
  });

  it('pages : tout est sous /admin/, et le jeu public ne connaît rien de ce mode', async (t) => {
    const { url } = await serve(t, instance());
    const redirect = await fetch(`${url}/admin?table=ABCD`, { redirect: 'manual' });
    assert.deepEqual([redirect.status, redirect.headers.get('location')], [308, '/admin/?table=ABCD']);
    const join = await fetch(`${url}/admin/join/?code=ABCD`, { redirect: 'manual' });
    assert.equal(join.headers.get('location'), '/admin/join?code=ABCD');
    const text = async (path: string) => (await fetch(url + path)).text();
    assert.equal(await text('/admin/'), 'table.html');
    assert.equal(await text('/admin/mj?table=ABCD'), 'table.html');
    assert.equal(await text('/admin/?code=ABCD'), 'player.html');
    for (const path of ['/', '/mj', '/table.html', '/admin//', '/admin//x:y']) assert.equal((await fetch(url + path)).status, 404, path);
    const open = await serve(t);
    for (const path of ['/admin', '/admin/', '/admin/mj']) assert.equal((await fetch(open.url + path)).status, 404, path);
    const visitor = await Client.open(open.port);
    await visitor.refused({ t: 'create_test', ...V, key: '', config: setup }, 'BAD_TYPE');
  });
});
