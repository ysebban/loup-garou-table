import assert from 'node:assert/strict';
import { it } from 'node:test';
import { adjust, browse } from '../support/browser.ts';

it('salon : changer les places sans changer le QR, choisir la carte à enlever, retirer quelqu’un, distribuer', async (t) => {
  const { open, phone, shot, app, errors } = await browse(t, { pace: 1 });
  const table = await open('/', undefined, { width: 1024, height: 768 });
  await table.waitForSelector('#status.online');
  await table.selectOption('#tie', 'none');
  await adjust(table, 'wolves', -1);
  await adjust(table, 'expected', -4); // un loup et trois rôles : aucun villageois
  await table.click('#create');
  const poster = await table.getAttribute('.invite img', 'src');
  const code = (await table.textContent('.invite strong'))!;
  const seats = (by: 1 | -1) => table.click(`[data-seats="${by}"]`);
  await table.getByText('1 Loup-garou · Voyante · Sorcière · Chasseur').waitFor();
  await seats(1);
  await table.getByText('5 joueurs', { exact: true }).waitFor();
  // Deux appuis avant toute réponse du serveur comptent deux fois.
  await table.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector<HTMLElement>('[data-seats="1"]')!.click(); });
  await table.getByText('7 joueurs', { exact: true }).waitFor();
  for (const left of [6, 5, 4]) {
    await seats(-1);
    await table.getByText(`${left} joueurs`, { exact: true }).waitFor();
  }
  await seats(-1);
  await table.getByText('Trop de cartes pour 3 joueurs').waitFor();
  assert.equal(await table.locator('#ask [data-cut]').count(), 3, 'le dernier loup ne se retire pas');
  await shot(table, 'salon-trop-de-cartes');
  await table.click('#ask [data-keep]');
  await seats(-1);
  await table.click('[data-cut=chasseur]');
  await table.getByText('3 joueurs', { exact: true }).waitFor();
  assert.equal(await table.getAttribute('.invite img', 'src'), poster, 'le QR ne change pas');

  const phones = [];
  for (const name of ['Ana', 'Ben', 'Cam']) {
    const page = await phone(`/join?code=${code}`);
    await page.fill('#i-name', name);
    await page.click('#b-join');
    await table.getByText(name, { exact: true }).waitFor();
    phones.push(page);
  }
  const [, , cam] = phones as [typeof table, typeof table, typeof table];
  await table.click('[aria-label="Retirer Cam"]');
  await shot(table, 'salon-retirer');
  await table.click('#ask [data-out]');
  await cam.getByText('La tablette t’a retiré de la table.').waitFor();
  assert.equal(await table.locator('#advance').count(), 0);
  await cam.click('#b-join');
  await table.click('#advance');
  await cam.getByText('Ta carte secrète').waitFor();
  assert.equal(app.rooms.all()[0]!.game.state.phase, 'CARDS');
  assert.deepEqual(errors, []);
});
