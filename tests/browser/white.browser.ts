import assert from 'node:assert/strict';
import { it } from 'node:test';
import { adjust, browse } from '../support/browser.ts';
import { seat, setup } from '../support/client.ts';

it('Loup blanc : quinze rôles au salon, minorité comptée avec lui, deuxième réveil et victoire seul', async (t) => {
  const { app, open, port, shot, errors } = await browse(t, { pace: 1, tickMs: 15 });
  const page = await open('/mj');
  await page.waitForSelector('.roster');
  assert.equal(await page.locator('.roster [data-role]').count(), 15);
  await page.selectOption('#tie', 'none');
  await page.click('#wolves ~ [data-n="1"]');
  await page.click('[data-role=loup-blanc]');
  await page.getByText('Trop de loups. Rajoutez des joueurs ou enlevez des loups.').waitFor();
  assert.equal(await page.getAttribute('[data-role=loup-blanc]', 'aria-pressed'), 'false');
  await adjust(page, 'expected', 1);
  await page.click('[data-role=loup-blanc]');
  assert.equal(await page.getAttribute('[data-role=loup-blanc]', 'aria-pressed'), 'true');
  await shot(page, 'salon');

  const { tablet, room } = await seat(port, { ...setup, expected: 7, wolves: 2, tie: 'none', roles: ['loup-blanc'] });
  await tablet.close();
  await page.evaluate(([code, key]) => sessionStorage.setItem(`lg.key.${code}`, key!), [room.code, room.tabletKey]);
  await page.goto(`${page.url().split('?')[0]}?table=${room.code}`);
  await page.waitForSelector('#status.online');
  await page.locator('.collective').waitFor();
  const { game, players } = app.rooms.all()[0]!;
  const all = players.all();
  all.forEach((player, i) => { player.role = (['loup-garou', 'loup-garou', 'loup-blanc'] as const)[i] ?? 'villageois'; });
  for (const player of all) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
  const until = async (done: () => boolean) => {
    for (const limit = Date.now() + 8000; !done();) {
      assert.ok(Date.now() < limit);
      game.state.until = Date.now();
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  await until(() => game.state.current?.step === 'loup-blanc' && game.state.current.stage === 'waiting');
  assert.equal(game.state.night, 2);
  await page.click('#wake');
  await page.getByText('Quel loup veux-tu tuer ?').waitFor();
  await page.getByText('Ne tuer personne', { exact: true }).waitFor();
  assert.equal(await page.locator('[data-target]').count(), 2);
  await page.click(`[data-target="${all[0]!.id}"]`);
  await page.getByText(`Tuer ${all[0]!.name}`, { exact: true }).waitFor();
  await shot(page, 'loup-blanc-choix');
  await page.click('#night-confirm');
  await until(() => game.state.phase === 'DEBATE');
  assert.equal(all[0]!.alive, false);
  game.casualties(all.filter((p) => p !== all[2]).map(({ id }) => id), 'Verdict');
  await until(() => game.state.phase === 'ENDED');
  await page.getByText('Le Loup blanc gagne').waitFor();
  await page.waitForTimeout(500);
  await shot(page, 'loup-blanc-gagne');
  assert.deepEqual(errors, []);
});
