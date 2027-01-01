import assert from 'node:assert/strict';
import { it } from 'node:test';
import { browse } from '../support/browser.ts';

it('table publique : aucune entrée de simulation et anciennes URL fermées', async (t) => {
  const { open, errors, url } = await browse(t);
  const table = await open('/mj');
  await table.waitForSelector('#status.online');
  assert.equal(await table.getByText(/^Admin$/i).count(), 0);
  for (const path of ['/admin', '/admin/', '/admin.html', '/admin/player.html']) {
    const response = await table.goto(url + path);
    assert.equal(response?.status(), 404, path);
    assert.equal(await table.locator('body').innerText(), '404');
  }
  assert.deepEqual(errors, []);
});

it('salon : refuser un doublon, corriger le prénom et retrouver sa place après actualisation', async (t) => {
  const { open, phone, errors, app } = await browse(t);
  const table = await open('/mj');
  await table.waitForSelector('#status.online');
  await table.selectOption('#tie', 'none');
  await table.click('#create');
  const join = '/?code=' + await table.textContent('.invite strong');
  const first = await phone(join);
  await first.fill('#i-name', 'Lina');
  await first.click('#b-join');
  await table.getByText('Lina', { exact: true }).waitFor();
  const next = await phone(join);
  await next.fill('#i-name', 'LINA');
  await next.click('#b-join');
  await next.getByText(/Ce pseudo est déjà connecté/).first().waitFor();
  assert.equal(app.rooms.all()[0]!.players.all().length, 1);
  await next.fill('#i-name', 'Malo');
  await next.click('#b-join');
  await table.getByText('Malo', { exact: true }).waitFor();
  await next.getByText('sur 8 joueurs').waitFor();
  await next.reload();
  await next.getByText('sur 8 joueurs').waitFor();
  assert.deepEqual(app.rooms.all()[0]!.players.all().map(p => p.name), ['Lina', 'Malo']);
  assert.deepEqual(errors, []);
});

it('réglages : retirer l’Ange et réinitialiser la règle d’égalité avant création', async (t) => {
  const { open, errors } = await browse(t);
  const page = await open('/mj', undefined, { width: 768, height: 1024 });
  await page.waitForSelector('#status.online');
  await page.click('[data-role=ange]');
  assert.ok(await page.isVisible('#opening'));
  await page.click('[data-role=ange]');
  assert.ok(await page.isHidden('#opening'));
  await page.selectOption('#tie', 'none');
  assert.ok(await page.isEnabled('#create'));
  await page.selectOption('#tie', '');
  assert.ok(await page.isDisabled('#create'));
  assert.ok(await page.isVisible('#tie-hint'));
  assert.deepEqual(errors, []);
});
