import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { Page } from 'playwright-core';
import { adjust, browse, readCard } from '../support/browser.ts';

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
  await shot(table, 'salon-complet');
  await table.click('#advance');
  const [creator, seer, , , victim] = phones as [Page, Page, Page, Page, Page];

  await Promise.all(phones.map(async (page) => {
    await page.getByText('Ta carte secrète').waitFor();
    await readCard(page, async () => {
      if (page !== creator) return;
      assert.equal(await page.textContent('#card-face h2'), 'Loup-garou');
      await shot(page, 'carte');
    });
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
    await page.getByText('C’est la nuit, endors-toi…').waitFor();
    await page.locator('#night-calls .is-called').getByText('Cupidon').waitFor();
    assert.equal(await page.innerHTML('#card-face'), '', 'la carte quitte la page');
  }));
  const followed = await Promise.all(phones.map((page) => page.innerText('body')));
  assert.equal(new Set(followed.map((text) => text.trim())).size, 1, 'tous les téléphones montrent le même suivi');
  assert.doesNotMatch(followed[0]!, /Lou\b|Max|Noé/);
  await shot(victim, 'nuit-suivi');
  await choose('Lou');
  await choose('Max');
  await confirm();
  await victim.locator('#night-calls .is-answered').getByText('Cupidon').waitFor();
  await wake('La Voyante');
  await choose('Créatrice');
  await confirm();
  await table.getByText('est Loup-garou.').waitFor();
  await shot(table, 'vision');
  await table.click('#hide');
  assert.doesNotMatch(await table.innerText('#stage'), /Loup-garou/);
  await table.getByText('Chacun regarde sa carte', { exact: true }).waitFor();
  await Promise.all(phones.map((page) => page.getByText(/Touche le sceau, à l’abri/).waitFor()));
  await shot(table, 'amoureux');
  await Promise.all([
    readCard(seer, () => seer.getByText(/Tu aimes Max &amp; "Co"/).waitFor()),
    readCard(creator, async () => {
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
  await table.getByText('La meute a attaqué Noé.').waitFor();
  await shot(table, 'sorciere');
  await table.click('#let');
  await table.getByText('Tu ne sauves pas Noé.').waitFor();
  await shot(table, 'sorciere-mort');
  await confirm();
  await table.getByText('Aube', { exact: true }).waitFor();
  await table.locator('.revealed').getByText(/Noé Villageois/).waitFor();
  for (const line of ['Cupidon a créé un couple.', 'La Voyante a regardé une carte.', 'La meute a attaqué.', 'La Sorcière n’a pas utilisé de potion.']) {
    await Promise.all([table.locator('.recap').getByText(line).waitFor(), victim.locator('#p-recap').getByText(line).waitFor()]);
  }
  await shot(table, 'aube');
  await shot(victim, 'aube-telephone');
  await readCard(seer, async () => {
    await seer.getByText(/Tu aimes Max &amp; "Co"/).waitFor();
  });
  const oracle = phones[app.rooms.all()[0]!.players.all().findIndex((p) => p.role === 'voyante')]!;
  await readCard(oracle, async () => {
    await oracle.getByText('Nuit 1 · Créatrice : Loup-garou.').waitFor();
    await shot(oracle, 'moi-voyante');
  });
  assert.doesNotMatch(await table.innerText('#stage'), /Tu aimes/);
  // Le jour, rien ne presse : un bouton nomme l'étape suivante, et il n'y a pas de chrono.
  const press = async (label: string) => {
    assert.equal(await table.locator('#remaining').count(), 0);
    await table.locator('#advance').getByText(label, { exact: true }).click();
  };
  await press('Ouvrir le débat');
  await table.getByText('Le débat du village', { exact: true }).waitFor();
  await seer.click('#b-roster');
  await seer.locator('#roster-dead li').filter({ hasText: 'Noé' }).getByText('Villageois').waitFor();
  assert.equal(await seer.locator('#roster-list li').count(), 4);
  await shot(seer, 'les-autres-jour');
  await seer.click('#b-roster-close');
  await seer.click('#b-action');
  await seer.getByText('1 prêt à voter sur 4').waitFor();
  await seer.getByText(/^Aube 1 · /).first().waitFor();
  await shot(seer, 'debat-telephone');
  await table.getByText('1 / 4 prêts à voter').waitFor();
  await seer.getByText('Attends, pas encore').click();
  await seer.getByText('0 prêt à voter sur 4').waitFor();
  await press('Passer au vote éliminatoire');

  await table.getByText('Le vote du village', { exact: true }).waitFor();
  assert.equal(await victim.isVisible('#b-action'), false);
  await shot(table, 'scrutin');
  await shot(victim, 'elimine');
  for (const page of phones.slice(0, 4)) {
    await page.click('#b-action');
    await page.locator('.ballot').filter({ hasText: page === creator ? 'Ne voter contre personne' : 'Créatrice' }).click();
    if (page === creator) await shot(page, 'bulletin');
    await page.click('#vote-confirm');
    if (page !== creator) continue;
    await page.getByText('✓ C’est noté. Tu peux encore changer.').waitFor();
    await page.reload();
    await page.getByText('Changer mon vote').waitFor();
  }
  await table.locator('.recap').getByText('Lou → Créatrice').waitFor();
  await victim.locator('#p-recap').getByText('Créatrice s’abstient').waitFor();
  await shot(table, 'verdict');
  await shot(victim, 'verdict-telephone');
  await press('Continuer');
  await table.getByText('Le village gagne', { exact: true }).waitFor();
  await shot(table, 'final');
  await table.locator('.chronicle').getByText(/\(Voyante\) a vu la carte de Créatrice : Loup-garou\./).waitFor();
  await victim.click('#b-story');
  await victim.locator('#story-list').getByText('La meute (Créatrice) a attaqué Noé.').waitFor();
  await shot(victim, 'histoire-finale');
  assert.match(await table.innerText('#stage'), /Créatrice · 3/);
  await table.click('#again');
  await table.waitForSelector('#create');
  assert.deepEqual(errors, []);
});
