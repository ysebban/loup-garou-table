import assert from 'node:assert/strict';
import { it } from 'node:test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { Client, V, readyAll, seat, serve } from '../support/client.ts';

it('partie complète sur le réseau : QR lisible, nuit, vote modifiable, retour en cours de scrutin, victoire', async (t) => {
  const { port } = await serve(t);
  const { tablet, room, phones } = await seat(port);
  const png = PNG.sync.read(Buffer.from(room.qr.split(',')[1], 'base64'));
  const read = jsQR as unknown as (data: Uint8ClampedArray, w: number, h: number) => { data: string } | null;
  assert.equal(read(new Uint8ClampedArray(png.data), png.width, png.height)?.data, room.joinUrl);
  assert.ok(!room.joinUrl.includes(room.tabletKey));

  const [wolf, a, b, c, victim] = phones as [typeof phones[0], typeof phones[0], typeof phones[0], typeof phones[0], typeof phones[0]];
  for (const phone of phones) assert.equal((await phone.personal('CARDS')).role, phone === wolf ? 'loup-garou' : 'villageois');
  await readyAll(phones);

  const call = await tablet.wait((m) => m.panel?.stage === 'calling');
  const input = (kind: string, more = {}) => ({ t: 'night_input', turn: call.turn, kind, ...more });
  await wolf.refused(input('wake'), 'NOT_DISPLAY');
  await wolf.refused({ t: 'act', turn: call.turn, kind: 'vote', target: victim.seat.id }, 'FORBIDDEN');
  await tablet.ok(input('spoken'), 'table');
  await tablet.ok(input('wake'), 'table');
  await tablet.ok(input('loups', { target: victim.seat.id }), 'table');

  const vote = await tablet.reach('VOTE');
  const ballot = (target: { seat: Record<string, any> }) => ({ t: 'act', turn: vote.turn, kind: 'vote', target: target.seat.id });
  await victim.refused(ballot(a), 'FORBIDDEN');
  await wolf.ok(ballot(a), 'personal');
  await wolf.close();
  const offline = await tablet.wait((m) => m.phase === 'VOTE' && m.players.some((p: any) => !p.online));
  assert.equal(offline.paused, false);
  const back = await Client.open(port, 'player');
  await back.refused({ t: 'join', ...V, code: room.code, token: 'incorrect' }, 'BAD_TOKEN');
  await back.ok({ t: 'join', ...V, code: room.code, token: wolf.seat.token }, 'joined');
  const resumed = await back.personal('VOTE');
  assert.ok(resumed.action?.kind === 'vote' && resumed.action.choice === a.seat.id, 'bulletin retrouvé');
  for (const phone of [a, b, c]) phone.send(ballot(wolf));
  const end = await tablet.reach('ENDED');
  assert.ok(end.phase === 'ENDED' && end.winner === 'village');
  assert.ok(end.history.some(({ text }) => text.includes('Nom0 · 3')));
});
