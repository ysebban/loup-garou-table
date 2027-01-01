import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { NightInput } from '../../src/game/game.messages.ts';
import { adjust, browse, readCard } from '../support/browser.ts';
import { Client, V } from '../support/client.ts';

it('Marionnettiste et Somnambulisme : réglage, annonce du matin, silence visible, carte brisée', async (t) => {
  const { app, open, phone, port, shot, errors } = await browse(t, { pace: 1, tickMs: 15 });
  const table = await open('/');
  await table.waitForSelector('#status.online');
  await table.selectOption('#tie', 'none');
  await adjust(table, 'expected', -2);
  await adjust(table, 'wolves', -1);
  await table.selectOption('#sleepwalking', 'yes');
  await table.click('[data-role=voyante]');
  assert.equal(await table.isVisible('#sleepwalking'), false, 'pas de vision sans Voyante');
  await table.click('[data-role=voyante]');
  await table.click('[data-role=marionnettiste]');
  await table.locator('#dream').scrollIntoViewIfNeeded();
  await shot(table, 'reglages');
  await table.click('#create');
  await table.getByText(/le rôle vu par la Voyante est annoncé/).waitFor();
  const code = (await table.textContent('.invite strong'))!;
  const mine = await phone(`/?code=${code}`);
  await mine.fill('#i-name', 'Gaspard');
  await mine.click('#b-join');
  await table.getByText('Gaspard', { exact: true }).waitFor();
  for (const name of ['Lou', 'Éva', 'Noé', 'Ana', 'Max']) await (await Client.open(port, 'player')).ok({ t: 'join', ...V, code, name }, 'joined');
  await table.click('#advance');
  await mine.getByText('Ta carte secrète').waitFor();

  const { game, players } = app.rooms.all()[0]!;
  players.all().forEach((player, i) => {
    player.role = (['marionnettiste', 'loup-garou', 'voyante', 'sorciere', 'chasseur', 'villageois'] as const)[i]!;
  });
  for (const player of players.all()) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
  const [gaspard, wolf] = players.all();
  const until = async (done: () => boolean) => {
    for (const limit = Date.now() + 8000; !done();) {
      assert.ok(Date.now() < limit);
      game.state.until = Date.now();
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  for (const [step, target] of [['voyante', wolf!], ['loups', gaspard!]] as const) {
    await until(() => game.state.current?.step === step && game.state.current.stage === 'waiting');
    for (const kind of ['wake', step] as const) {
      game.nightInput({ t: 'night_input', turn: game.state.turn, kind, ...(kind !== 'wake' && { target: target.id }) } as NightInput);
    }
  }
  await until(() => game.state.phase === 'REPORT');
  await table.getByText(/La marionnette de Gaspard s’est brisée.*Elle a vu un Loup-Garou\./).waitFor();
  await table.locator('.villagers li').filter({ hasText: 'Gaspard' }).getByText('ne parle plus').waitFor();
  await shot(table, 'marionnette-aube');
  await until(() => game.state.phase === 'DEBATE');
  await mine.getByText(/Ta marionnette est brisée/).waitFor();
  await readCard(mine, async () => {
    await mine.getByText('Ta marionnette t’a sauvé la vie. Tu ne parles plus.').waitFor();
    await mine.waitForTimeout(400);
    await shot(mine, 'marionnette-carte');
  });
  await shot(mine, 'marionnette-debat');
  await mine.click('#b-roster');
  await mine.locator('#roster-list li').filter({ hasText: 'Gaspard' }).getByText('toi, ne parle plus').waitFor();
  assert.deepEqual(errors, []);
});
