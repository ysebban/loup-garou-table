import assert from 'node:assert/strict';
import { it } from 'node:test';
import { adjust, browse } from '../support/browser.ts';

it('Ange : débat avant la nuit, vote sur petit écran, reprise et victoire immédiate', async (t) => {
  const { open, shot, errors } = await browse(t);
  const table = await open('/mj', undefined, { width: 1024, height: 768 });
  await table.waitForSelector('#status.online');
  await adjust(table, 'wolves', -1);
  await adjust(table, 'expected', -3);
  await table.click('[data-role=ange]');
  await table.getByText(/Avec l’Ange, on débat/).waitFor();
  assert.ok(await table.isDisabled('#create'));
  assert.ok(await table.isVisible('#tie-hint'));
  await shot(table, 'setup');
  await table.selectOption('#tie', 'runoff');
  assert.ok(await table.isHidden('#tie-hint'));
  await table.click('#create');
  const code = await table.textContent('.invite strong');
  const names = ['Alexandrine', 'Maximilien', 'Noé', 'Zoé', 'Léa'];
  const phones = [];
  for (const name of names) {
    const page = await open('/?code=' + code, undefined, { width: 320, height: 568 });
    phones.push(page);
    await page.fill('#i-name', name);
    await page.click('#b-join');
    await table.getByText(name, { exact: true }).waitFor();
  }
  let angel = '';
  for (const [i, page] of phones.entries()) {
    await page.locator('#card').hover();
    await page.mouse.down();
    await page.waitForSelector('#card-face h2');
    if (await page.textContent('#card-face h2') === 'Ange') {
      angel = names[i]!;
      await shot(page, 'ange');
    }
    await page.mouse.up();
    assert.equal(await page.innerHTML('#card-face'), '');
    await page.click('#b-action');
  }
  assert.ok(angel);
  await table.getByText('Le débat du village', { exact: true }).waitFor();
  await shot(table, 'debate');
  await shot(phones[0]!, 'phone');
  await table.click('#advance');
  for (const [i, page] of phones.entries()) {
    await page.click('#b-action');
    if (!i) {
      assert.ok(await page.evaluate(() => document.querySelector('.ballot--pass')!.getBoundingClientRect().bottom
        <= document.querySelector('.vote__bar')!.getBoundingClientRect().top), 'abstention visible sans défilement');
      await shot(page, 'vote');
      assert.ok(await page.evaluate(() => document.querySelector('.vote__bar img')!.getBoundingClientRect().top
        >= document.querySelector('.vote__bar')!.getBoundingClientRect().top), 'urne dans la barre');
    }
    const choice = page.locator('.ballot').filter({ hasText: names[i] === angel ? 'Je passe' : angel });
    if (i === 1) {
      await page.setViewportSize({ width: 568, height: 320 });
      await choice.press('Space');
      assert.ok(await choice.evaluate((el) => el === document.activeElement), 'le choix conserve le focus');
      assert.ok(await choice.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= document.querySelector('.vote__bar')!.getBoundingClientRect().top;
      }), 'la barre laisse le choix visible en paysage');
      await shot(page, 'landscape');
    } else await choice.click();
    assert.equal(await choice.getAttribute('aria-pressed'), 'true');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click('#vote-confirm');
    if (!i) {
      await page.getByText(/Vote enregistré/).waitFor();
      await page.reload();
      await page.getByText('Modifier mon vote').waitFor();
    }
  }
  await shot(table, 'results');
  await table.click('#advance');
  await shot(table, 'end');
  await table.getByText('L’Ange gagne', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});
