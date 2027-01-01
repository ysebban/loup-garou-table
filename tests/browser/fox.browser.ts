import assert from 'node:assert/strict';
import { it } from 'node:test';
import { browse } from '../support/browser.ts';
import { seat, setup } from '../support/client.ts';

it('Renard : trois personnes au plus, réponse masquable, passage ; la rouille du Chevalier s’annonce le soir', async (t) => {
  const { app, open, port, shot, errors } = await browse(t, { pace: 1, tickMs: 15 });
  const { tablet, room } = await seat(port, { ...setup, expected: 8, wolves: 2, tie: 'none', roles: ['renard', 'chevalier'] });
  await tablet.close();
  const page = await open('/mj');
  await page.evaluate(([code, key]) => sessionStorage.setItem(`lg.key.${code}`, key!), [room.code, room.tabletKey]);
  await page.goto(`${page.url().split('?')[0]}?table=${room.code}`);
  await page.waitForSelector('#status.online');
  await page.locator('.collective').waitFor();
  const { game, players } = app.rooms.all()[0]!;
  const all = players.all();
  all.forEach((player, i) => { player.role = (['loup-garou', 'loup-garou', 'renard', 'chevalier'] as const)[i] ?? 'villageois'; });
  for (const player of all) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
  const until = async (done: () => boolean) => {
    for (const limit = Date.now() + 8000; !done();) {
      assert.ok(Date.now() < limit);
      game.state.until = Date.now();
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  const call = (step: string) => until(() => game.state.current?.step === step && game.state.current.stage === 'waiting');
  const tap = (i: number) => page.click(`[data-target="${all[i]!.id}"]`);
  const pressed = () => page.locator('[data-target][aria-pressed=true]').count();

  await call('renard');
  await page.click('#wake');
  await page.getByText('Ne flairer personne', { exact: true }).waitFor();
  await tap(4);
  assert.equal(await page.isDisabled('#night-confirm'), true, 'une seule personne ne suffit pas');
  assert.equal(await page.textContent('#night-confirm'), 'Encore 2 noms');
  for (const i of [5, 6, 0]) await tap(i);
  assert.equal(await pressed(), 3, 'la quatrième remplace la première');
  await page.getByText(/^Flairer .+, .+ et .+/).waitFor();
  await shot(page, 'renard-choix');
  await page.click('#night-confirm');
  await page.getByText('Au moins un loup se cache dans ce groupe.').waitFor();
  await shot(page, 'renard-reponse');
  await page.click('#hide');
  await page.getByText(/Écran masqué/).waitFor();
  assert.doesNotMatch(await page.innerText('#stage'), /loup/i);

  await call('loups');
  await page.click('#wake');
  await tap(3);
  await page.click('#night-confirm');
  await until(() => game.state.title === 'Crépuscule');
  await page.getByText(/L'épée rouillée du Chevalier fait son œuvre\. Hors jeu/).waitFor();
  await page.waitForTimeout(500);
  await shot(page, 'crepuscule');
  assert.equal(all.slice(0, 2).filter((p) => p.alive).length, 1);

  await call('renard');
  await page.click('#wake');
  await page.click('#night-confirm');
  await page.getByText(/Écran masqué/).waitFor();
  assert.deepEqual(errors, []);
});
