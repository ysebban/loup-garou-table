import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import type { Room } from '../room/room.model.ts';
import { RoomRepository } from '../room/room.repository.ts';
import { rolloutServer } from './rollout.ts';

test('le changement de table refuse les parties en cours et réserve une instance vide', async t => {
  const rooms = new RoomRepository();
  const current = 'sha256:' + 'a'.repeat(64);
  const next = 'sha256:' + 'b'.repeat(64);
  const server = rolloutServer(rooms, current).listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const prepare = async (target: string, method = 'POST') =>
    (await fetch(`http://127.0.0.1:${address.port}/prepare/${target}`, { method })).status;
  assert.equal(await prepare(next, 'GET'), 404);
  assert.equal(await prepare('invalid'), 404);
  assert.equal(await prepare(current), 204);
  const room = { code: 'ABCD' } as Room;
  rooms.add(room);
  assert.equal(await prepare(next), 409);
  assert.equal(await prepare(current), 204);
  rooms.remove(room);
  assert.equal(await prepare(next), 204);
  assert.throws(() => rooms.add(room), /Mise à jour/);
  t.mock.method(performance, 'now', () => 1e12);
  rooms.add(room);
  assert.equal(rooms.size, 1);
});
