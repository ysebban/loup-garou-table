import assert from 'node:assert/strict';
import { it } from 'node:test';
import { adjust, browse } from '../support/browser.ts';

it('effectifs : un ajout de trop est refusé sur place, la carte rougit et la raison s’affiche', async (t) => {
  const { open, shot, errors } = await browse(t);
  const page = await open('/', () => {
    const buzzes: unknown[] = [];
    Object.assign(window, { buzzes });
    Object.defineProperty(navigator, 'vibrate', { value: (ms: unknown) => buzzes.push(ms) > 0 });
  });
  await page.waitForSelector('#status.online');
  await page.selectOption('#tie', 'none');
  const pressed = (role: string) => page.getAttribute(`[data-role=${role}]`, 'aria-pressed');
  const buzzes = () => page.evaluate(() => (window as unknown as { buzzes: unknown[] }).buzzes.length);

  // Huit joueurs, deux loups, trois rôles : il reste trois places.
  for (const role of ['cupidon', 'salvateur', 'renard']) await page.click(`[data-role=${role}]`);
  await page.getByText('0 simple villageois').waitFor();
  assert.equal(await buzzes(), 0);
  await page.click('[data-role=ange]');
  await page.locator('[data-role=ange].refused').waitFor();
  await page.getByRole('alert').filter({ hasText: 'La table est pleine. Rajoutez des joueurs ou enlevez un loup ou un rôle.' }).waitFor();
  await shot(page, 'refus');
  assert.deepEqual([await pressed('ange'), await buzzes()], ['false', 1]);
  await page.click('#expected ~ [data-n="1"]');
  await page.click('[data-role=ange]');
  assert.equal(await pressed('ange'), 'true');

  await adjust(page, 'expected', -1);
  await page.locator('.census--expected.refused').waitFor();
  await page.getByText('Enlevez d’abord un loup ou un rôle.').waitFor();
  assert.equal(await page.innerText('#expected'), '9');

  // Retirer est toujours permis, et la table reste ouvrable du début à la fin.
  for (const role of ['ange', 'renard', 'salvateur', 'cupidon']) await page.click(`[data-role=${role}]`);
  await adjust(page, 'wolves', 3);
  await page.locator('.census--wolves.refused').waitFor();
  await page.getByText('Trop de loups. Rajoutez des joueurs ou enlevez des loups.').waitFor();
  assert.equal(await page.innerText('#wolves'), '4');
  assert.ok(await page.isEnabled('#create'));
  await page.waitForFunction(() => !document.querySelector('.refused'));

  const outlined = await page.evaluate(() => ['.census label', '.roster span', '#ability', '.rule > span', '.rule select', '#summary', '#help', '#sound']
    .filter((part) => !getComputedStyle(document.querySelector(part)!).textShadow.includes('-1px -1px')));
  assert.deepEqual(outlined, [], 'un trait noir entoure chaque texte');
  assert.deepEqual(errors, []);
});
