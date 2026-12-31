import assert from 'node:assert/strict';
import { it } from 'node:test';
import { browse } from '../support/browser.ts';
import { seat, setup } from '../support/client.ts';

it('Ange et Voleur : vote d’ouverture, cartes écartées sur la tablette seulement, choix imposé et fin de l’Ange', async (t) => {
  const { app, open, port, shot, errors } = await browse(t, { pace: 1, tickMs: 15 });
  const { tablet, room } = await seat(port, { ...setup, expected: 8, wolves: 2, tie: 'none', roles: ['voleur', 'ange'] });
  await tablet.close();
  const page = await open('/mj');
  await page.evaluate(([code, key]) => sessionStorage.setItem(`lg.key.${code}`, key!), [room.code, room.tabletKey]);
  await page.goto(`${page.url().split('?')[0]}?table=${room.code}`);
  await page.waitForSelector('#status.online');
  await page.locator('.collective').waitFor();
  const { game, players } = app.rooms.all()[0]!;
  const all = players.all();
  all.forEach((player, i) => { player.role = (['loup-garou', 'loup-garou', 'voleur'] as const)[i] ?? 'villageois'; });
  game.state.aside = ['ange', 'loup-garou'];
  for (const player of all) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
  const until = async (done: () => boolean) => {
    for (const limit = Date.now() + 8000; !done();) {
      assert.ok(Date.now() < limit);
      game.state.until = Date.now();
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  await until(() => game.state.phase === 'VOTE');
  await page.getByText(/Avant la première nuit/).waitFor();
  await shot(page, 'vote-ouverture');

  const call = async (step: string) => {
    await until(() => game.state.current?.step === step && game.state.current.stage === 'waiting');
    await page.click('#wake');
  };
  await call('voleur');
  await page.getByText('Garder ma carte').waitFor();
  assert.equal(await page.locator('.spoils button').count(), 2);
  game.state.aside = ['loup-garou', 'loup-garou'];
  await page.reload();
  await page.getByText('Tu dois prendre un loup.').waitFor();
  assert.equal(await page.isDisabled('#night-confirm'), true, 'deux loups écartés : il ne peut pas garder sa carte');
  game.state.aside = ['ange', 'loup-garou'];
  await page.reload();
  await page.click('.spoils [data-target="0"]');
  await page.getByText('Prendre cette carte').waitFor();
  await page.waitForTimeout(200);
  await shot(page, 'voleur-choix');
  const fits = await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
  assert.ok(fits, 'les deux cartes et le bouton tiennent sans défiler');
  await page.click('#night-confirm');
  await page.getByText(/Écran masqué/).waitFor();
  assert.doesNotMatch(await page.innerText('#stage'), /ange|loup/i);

  await call('loups');
  await page.click(`[data-target="${all[2]!.id}"]`);
  await page.click('#night-confirm');
  await until(() => game.state.phase === 'ENDED');
  await page.getByText('L’Ange gagne').waitFor();
  await page.getByText(`${all[2]!.name} était l’Ange.`, { exact: false }).first().waitFor();
  await page.waitForTimeout(500);
  await shot(page, 'ange-gagne');
  assert.deepEqual(errors, []);
});

it('Voleur obligé de prendre un loup : le Loup blanc est aussi un choix valide', async (t) => {
  const { app, open, port, errors } = await browse(t, { pace: 1, tickMs: 15 });
  const { tablet, room } = await seat(port, { ...setup, expected: 5, wolves: 1, roles: ['voleur', 'loup-blanc'] });
  await tablet.close();
  const page = await open('/mj');
  await page.evaluate(([code, key]) => sessionStorage.setItem(`lg.key.${code}`, key!), [room.code, room.tabletKey]);
  await page.goto(`${page.url().split('?')[0]}?table=${room.code}`);
  await page.locator('.collective').waitFor();
  const { game, players } = app.rooms.all()[0]!;
  const all = players.all();
  all.forEach((player, i) => { player.role = i ? 'villageois' : 'voleur'; });
  game.state.aside = ['loup-garou', 'loup-blanc'];
  for (const player of all) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
  for (const limit = Date.now() + 8000; game.state.current?.stage !== 'waiting';) {
    assert.ok(Date.now() < limit);
    game.state.until = Date.now();
    await new Promise((r) => setTimeout(r, 20));
  }
  await page.click('#wake');
  await page.getByText('Tu dois prendre un loup.').waitFor();
  const white = page.locator('.spoils [data-target="1"]');
  assert.equal(await white.isEnabled(), true);
  await white.click();
  await page.click('#night-confirm');
  await page.getByText(/Écran masqué/).waitFor();
  assert.equal(all[0]!.role, 'loup-blanc');
  assert.equal(game.isLoner(all[0]!), true);
  assert.deepEqual(errors, []);
});
