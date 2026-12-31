import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { Page } from 'playwright-core';
import { adjust, browse } from '../support/browser.ts';

it('une tablette et cinq téléphones : nuit classique, amoureux avant la meute, révélation, vote et bilan', async (t) => {
  const { app, open, phone, shot, errors } = await browse(t, { pace: 0.25, tickMs: 15 });
  const table = await open('/', () => {
    speechSynthesis.speak = () => { throw Error('Voix de l’appareil'); };
  });
  await table.waitForSelector('#status.online');
  await table.selectOption('#tie', 'runoff');
  await adjust(table, 'expected', -3);
  await adjust(table, 'wolves', -1);
  for (const role of ['cupidon', 'chasseur']) await table.click(`[data-role=${role}]`);
  await table.selectOption('#reveal', 'yes');
  await shot(table, 'creation');
  await table.click('#create');
  const code = await table.textContent('.invite strong');
  await shot(table, 'invite');

  const phones: Page[] = [];
  for (const name of ['Créatrice', 'Lou', 'Max &amp; "Co"', 'Éva', 'Noé']) {
    const page = await phone(`/?code=${code}`);
    phones.push(page);
    await page.fill('#i-name', name);
    if (!phones[1]) await shot(page, 'inscription');
    await page.click('#b-join');
    await table.getByText(name, { exact: true }).waitFor();
  }
  const [creator, seer, , , victim] = phones as [Page, Page, Page, Page, Page];

  /** Maintient le sceau, observe, puis relâche. */
  async function hold(page: Page, look: () => Promise<unknown>) {
    await page.locator('#card').hover(); // attend que le sceau soit immobile et visible
    await page.mouse.down();
    await page.waitForSelector('#card-face h2');
    await look();
    await page.mouse.up();
    assert.equal(await page.innerHTML('#card-face'), '', 'la carte quitte la page');
  }
  await Promise.all(phones.map(async (page) => {
    await page.waitForSelector('#card');
    assert.equal(await page.locator('#b-action').isDisabled(), true);
    await hold(page, async () => {
      if (page !== creator) return;
      assert.equal(await page.textContent('#card-face h2'), 'Loup-garou');
      await shot(page, 'carte');
    });
    await page.click('#b-action');
  }));

  /** Termine l'étape en cours sans attendre son délai : le test ne dépend pas de la charge de la machine. */
  const skip = () => { app.rooms.all()[0]!.game.state.until = Date.now(); };
  const wake = async (title: string) => {
    await table.getByText(title, { exact: true }).waitFor();
    await table.click('#wake');
  };
  const choose = (name: string) => table.locator('[data-target]').filter({ hasText: name }).click();
  const confirm = () => table.click('#night-confirm');
  await wake('Cupidon');
  await Promise.all(phones.map(async (page) => {
    await page.waitForSelector('body[data-view=night]');
    assert.equal((await page.innerText('body')).trim(), '');
    assert.equal(await page.innerHTML('#card-face'), '', 'la carte quitte la page');
  }));
  await choose('Lou');
  await choose('Max');
  await confirm();
  await wake('La Voyante');
  await choose('Créatrice');
  await confirm();
  await table.getByText('est Loup-garou.').waitFor();
  await shot(table, 'vision');
  await table.click('#hide');
  assert.doesNotMatch(await table.innerText('#stage'), /Loup-garou/);
  await table.getByText('Chacun regarde sa carte', { exact: true }).waitFor();
  await Promise.all(phones.map((page) => page.getByText(/Garde le doigt sur le sceau, à l’abri/).waitFor()));
  await shot(table, 'amoureux');
  await Promise.all([
    hold(seer, () => seer.getByText(/Tu aimes Max &amp; "Co"/).waitFor()),
    hold(creator, async () => {
      await creator.getByText('Cupidon n’a pas pensé à toi.').waitFor();
      await shot(creator, 'sans-lien');
    }),
  ]);
  await shot(victim, 'amoureux-telephone');
  skip();
  await wake('La meute');
  await choose('Noé');
  await shot(table, 'meute');
  await confirm();
  await wake('La Sorcière');
  await table.getByText('Victime de la meute · Noé').waitFor();
  await shot(table, 'sorciere');
  await confirm();
  await table.getByText('Aube', { exact: true }).waitFor();
  await table.locator('.revealed').getByText(/Noé Villageois/).waitFor();
  await shot(table, 'aube');
  await hold(seer, () => seer.getByText(/Tu aimes Max &amp; "Co"/).waitFor());
  assert.doesNotMatch(await table.innerText('#stage'), /Tu aimes/);
  // Le jour, rien ne presse : un bouton nomme l'étape suivante, et il n'y a pas de chrono.
  const press = async (label: string) => {
    assert.equal(await table.locator('#remaining').count(), 0);
    await table.locator('#advance').getByText(label, { exact: true }).click();
  };
  await press('Ouvrir le débat');
  await table.getByText('Le débat du village', { exact: true }).waitFor();
  await press('Passer au vote éliminatoire');

  await table.getByText('Le vote du village', { exact: true }).waitFor();
  assert.equal(await victim.isVisible('#b-action'), false);
  await shot(table, 'scrutin');
  await shot(victim, 'elimine');
  for (const page of phones.slice(0, 4)) {
    await page.click('#b-action');
    await page.locator('.ballot').filter({ hasText: page === creator ? 'Je passe' : 'Créatrice' }).click();
    if (page === creator) await shot(page, 'bulletin');
    await page.click('#vote-confirm');
    if (page !== creator) continue;
    await page.getByText(/Vote enregistré/).waitFor();
    await page.reload();
    await page.getByText('Modifier mon vote').waitFor();
  }
  await press('Continuer');
  await table.getByText('Le village gagne', { exact: true }).waitFor();
  await shot(table, 'final');
  assert.match(await table.innerText('#stage'), /Créatrice · 3/);
  await table.click('#again');
  await table.waitForSelector('#create');
  assert.deepEqual(errors, []);
});
