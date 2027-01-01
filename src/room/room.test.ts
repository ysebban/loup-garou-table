import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { recompose } from '../game/game.setup.ts';
import { type ErrorCode, GameError } from '../shared/errors.ts';
import { MAX_ROOMS, findRoom, joinRoom, leaveRoom, openRoom, removePlayer, sweepRooms, takeTablet } from './room.core.ts';
import type { Census, GameSetup } from './room.messages.ts';
import { RoomRepository } from './room.repository.ts';
import { PROTOCOL } from '../shared/protocol.ts';

const setup: GameSetup = {
  expected: 3, wolves: 1, roles: [], tie: 'none', human: false, electMayor: false, sleepwalking: false, phones: false,
};
const rejects = (run: () => unknown, code: ErrorCode) =>
  assert.throws(run, (error) => error instanceof GameError && error.code === code);

function open() {
  const rooms = new RoomRepository();
  const deps = { rooms, now: () => 0, random: () => 0.999, pace: 1 };
  const room = openRoom(deps, setup);
  return { rooms, deps, room, join: { t: 'join', v: PROTOCOL, code: room.code } as const };
}

describe('Table', () => {
  it('la tablette se reprend avec sa clé seulement, et remplace la précédente', () => {
    const { room } = open();
    assert.equal(takeTablet(room, 1, room.tabletKey), null);
    rejects(() => takeTablet(room, 2, 'faux'), 'NOT_DISPLAY');
    rejects(() => takeTablet(room, 2, 'x'.repeat(room.tabletKey.length)), 'NOT_DISPLAY');
    rejects(() => takeTablet(room, 2, room.code), 'NOT_DISPLAY');
    assert.equal(room.tablet, 1);
    assert.equal(takeTablet(room, 2, room.tabletKey), 1);
    leaveRoom(room, 1);
    assert.equal(room.tablet, 2, 'le départ de l’ancienne connexion ne libère pas la nouvelle');
  });

  it('places uniques, carte gardée pour l’absent, aucun ajout après la distribution', () => {
    const { room, join } = open();
    takeTablet(room, 9, room.tabletKey);
    const { player } = joinRoom(room, 1, { ...join, name: 'Alice' });
    rejects(() => joinRoom(room, 2, { ...join, name: 'ALICE' }), 'NAME_TAKEN');
    rejects(() => joinRoom(room, 2, { ...join, name: ' <> ' }), 'BAD_NAME');
    joinRoom(room, 2, { ...join, name: 'Ben' });
    leaveRoom(room, 1);
    joinRoom(room, 3, { ...join, name: 'Cam' });
    assert.equal(room.game.state.phase, 'LOBBY', 'les cartes attendent la tablette');
    room.game.advance(1, null);
    assert.equal(room.game.state.phase, 'CARDS', 'un téléphone verrouillé ne retient pas la distribution');
    joinRoom(room, 5, { ...join, token: player.token });
    assert.ok(player.role);
    rejects(() => joinRoom(room, 6, { ...join, name: 'Dan' }), 'STARTED');
    rejects(() => joinRoom(room, 6, { ...join, token: 'inconnu' }), 'BAD_TOKEN');
  });

  it('un jeton repris remplace la connexion précédente', () => {
    const { room, join } = open();
    const { player } = joinRoom(room, 1, { ...join, name: 'Alice' });
    assert.equal(joinRoom(room, 2, { ...join, token: player.token }).replaced, 1);
    leaveRoom(room, 1);
    assert.equal(player.online, true, 'le départ de l’ancien onglet ne déconnecte pas le nouveau');
    assert.equal(room.players.size, 1);
  });

  it('verrouiller son téléphone laisse présent, fermer la page non', () => {
    const { room, join } = open();
    const { player } = joinRoom(room, 1, { ...join, name: 'Alice' });
    leaveRoom(room, 1);
    assert.deepEqual([player.online, player.connection], [true, null]);
    joinRoom(room, 2, { ...join, token: player.token });
    leaveRoom(room, 2, true);
    assert.deepEqual([player.online, player.connection], [false, null]);
  });

  it('au salon, les effectifs changent sans changer le code ; les règles suivent les cartes', () => {
    const { room, join } = open();
    const { game, code } = room;
    takeTablet(room, 9, room.tabletKey);
    const compose = (census: Census) => game.compose(recompose(game.config, census));
    compose({ expected: 5, wolves: 1, roles: ['voyante', 'cupidon'] });
    assert.ok(game.rules.some(({ call }) => call?.kind === 'cupidon'));
    rejects(() => compose({ expected: 3, wolves: 1, roles: ['voyante', 'cupidon', 'sorciere'] }), 'TOO_MANY_ROLES');
    compose({ expected: 4, wolves: 1, roles: ['voyante'] });
    assert.ok(!game.rules.some(({ call }) => call?.kind === 'cupidon'));
    for (const [i, name] of ['Ana', 'Ben', 'Cam', 'Dan'].entries()) joinRoom(room, i, { ...join, name });
    rejects(() => compose({ expected: 3, wolves: 1, roles: [] }), 'FULL');
    assert.equal(game.next, 'deal');
    const dan = room.players.byName('Dan')!;
    assert.equal(removePlayer(room, dan), 3);
    assert.equal(game.next, null, 'une place libre retient la distribution');
    rejects(() => game.advance(1, null), 'FORBIDDEN');
    rejects(() => joinRoom(room, 3, { ...join, token: dan.token }), 'BAD_TOKEN');
    compose({ expected: 3, wolves: 1, roles: ['voyante'] });
    game.advance(1, null);
    assert.equal(room.code, code);
    assert.deepEqual(room.players.all().map(({ role }) => role).sort(), ['loup-garou', 'villageois', 'voyante']);
    rejects(() => compose({ expected: 4, wolves: 1, roles: [] }), 'STARTED');
    rejects(() => removePlayer(room, room.players.byName('Ana')!), 'STARTED');
  });

  it('une table occupée puis quittée est supprimée, à compter du dernier départ', () => {
    let time = 0;
    const rooms = new RoomRepository();
    const room = openRoom({ rooms, now: () => time, random: () => 0, pace: 1 }, setup);
    takeTablet(room, 1, room.tabletKey);
    joinRoom(room, 2, { t: 'join', v: PROTOCOL, code: room.code, name: 'Ana' });
    time = 100;
    leaveRoom(room, 1);
    assert.equal(room.emptySince, null, 'un téléphone est encore là');
    time = 200;
    leaveRoom(room, 2);
    leaveRoom(room, 2);
    sweepRooms(rooms, 1199, 1000);
    assert.equal(rooms.size, 1);
    sweepRooms(rooms, 1200, 1000);
    assert.equal(rooms.size, 0);
  });

  it('code sans casse, capacité, suppression des tables vides', () => {
    const { rooms, deps, room } = open();
    assert.equal(findRoom(rooms, room.code.toLowerCase()), room);
    while (rooms.size < MAX_ROOMS) openRoom(deps, setup);
    rejects(() => openRoom(deps, setup), 'FULL');
    takeTablet(room, 1, room.tabletKey);
    leaveRoom(room, 1);
    assert.equal(room.emptySince, 0);
    takeTablet(room, 2, room.tabletKey);
    sweepRooms(rooms, 1000, 1001);
    assert.equal(rooms.size, MAX_ROOMS);
    sweepRooms(rooms, 1001, 1001);
    assert.deepEqual(rooms.all(), [room], 'une table occupée reste');
    rejects(() => findRoom(rooms, 'ABCD0'), 'NO_GAME');
  });
});
