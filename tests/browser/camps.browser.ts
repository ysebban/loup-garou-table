import assert from 'node:assert/strict';
import { it } from 'node:test';
import { browse, readCard } from '../support/browser.ts';
import { seat, setup } from '../support/client.ts';

it('Chien-loup et Enfant sauvage : le choix se fait sur la tablette, et seul leur téléphone dit leur camp', async (t) => {
  const { app, open, port, shot, errors } = await browse(t, { pace: 1, tickMs: 15 });
  const { tablet, room, phones } = await seat(port, { ...setup, expected: 9, wolves: 1, tie: 'none', roles: ['chien-loup', 'enfant-sauvage'] });
  await tablet.close();
  const page = await open('/mj');
  await page.evaluate(([code, key]) => sessionStorage.setItem(`lg.key.${code}`, key!), [room.code, room.tabletKey]);
  await page.goto(`${page.url().split('?')[0]}?table=${room.code}`);
  await page.waitForSelector('#status.online');
  await page.locator('.collective').waitFor();
  const { game, players } = app.rooms.all()[0]!;
  const all = players.all();
  all.forEach((player, i) => { player.role = (['loup-garou', 'chien-loup', 'enfant-sauvage'] as const)[i] ?? 'villageois'; });

  // Le téléphone du Chien-loup et celui de l'Enfant sauvage reprennent leur place dans un navigateur.
  const [dog, child] = await Promise.all([1, 2].map(async (i) => {
    const phone = await open('/', undefined, { width: 390, height: 664 });
    const { token, name } = phones[i]!.seat;
    await phone.evaluate(([code, saved]) => localStorage.setItem(`lg.live.${code}`, saved!), [room.code, JSON.stringify({ token, name })]);
    await phone.goto(`${phone.url().split('?')[0]}?code=${room.code}`);
    await phone.getByText('Ta carte secrète').waitFor();
    return phone;
  })) as [typeof page, typeof page];
  const read = async (phone: typeof page) => {
    let text = '';
    await readCard(phone, async () => { text = await phone.innerText('#card-face'); });
    return text;
  };
  assert.match(await read(dog), /Le camp de ton choix/);
  assert.match(await read(child), /Le village, pour l’instant/);

  for (const player of all) if (!player.ready) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
  const until = async (done: () => boolean) => {
    for (const limit = Date.now() + 8000; !done();) {
      assert.ok(Date.now() < limit);
      game.state.until = Date.now();
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  const call = async (step: string) => {
    await until(() => game.state.current?.step === step && game.state.current.stage === 'waiting');
    await page.click('#wake');
  };
  await call('chien-loup');
  await page.getByText('Avec qui veux-tu jouer ?').waitFor();
  assert.equal(await page.isDisabled('#night-confirm'), true);
  await page.click('[data-target=village]');
  await page.click('[data-target=loups]');
  assert.equal(await page.locator('[data-target][aria-pressed=true]').count(), 1, 'un seul camp');
  await shot(page, 'chien-loup-choix');
  await page.click('#night-confirm');
  await page.getByText(/Écran masqué/).waitFor();
  assert.doesNotMatch(await page.innerText('#stage'), /meute|village$/i);

  await call('enfant-sauvage');
  await page.getByText('Qui prends-tu pour modèle ?').waitFor();
  assert.equal(await page.locator(`[data-target="${all[2]!.id}"]`).count(), 0);
  await page.click(`[data-target="${all[3]!.id}"]`);
  await shot(page, 'enfant-sauvage-choix');
  await page.click('#night-confirm');

  await call('loups');
  await page.waitForSelector('[data-target]');
  assert.equal(await page.locator('[data-target]').count(), 7, 'le Chien-loup n’est plus une proie');
  await page.click(`[data-target="${all[4]!.id}"]`);
  await page.click('#night-confirm');
  await until(() => game.state.phase === 'DEBATE');
  await child.getByText('Le débat du village').waitFor();
  assert.match(await read(dog), /La meute\n[\s\S]*Tu as rejoint la meute/);
  assert.match(await read(child), new RegExp(`Ton modèle\\s*:?\\s*${all[3]!.name}`));

  game.casualties([all[3]!.id], 'Verdict');
  await until(() => game.state.phase === 'DEBATE');
  await child.waitForTimeout(100);
  assert.match(await read(child), /Ton modèle est mort/);
  assert.doesNotMatch(await child.innerText('body'), /meute|loup-garou/i, 'carte relâchée, plus rien ne le dit');
  assert.doesNotMatch(await page.innerText('body'), /\(Chien-loup\)|\(Enfant sauvage\)|choisi la meute|a rejoint la meute/i, 'le matin dit ce qu’ils ont fait, jamais qui ni quel camp');
  assert.deepEqual(errors, []);
});
