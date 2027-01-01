import assert from 'node:assert/strict';
import { it } from 'node:test';
import { testEdition } from '../../src/test-mode/test-mode.edition.ts';
import { adjust, browse } from '../support/browser.ts';

it('mode test : clé du lien, robots, vrai téléphone, écran d’un robot ouvert puis rendu', async (t) => {
  const { open, phone, shot, errors, app } = await browse(t, {
    edition: testEdition(null), pace: 1, tickMs: 20,
    // En ligne, seul ce chemin accepte d'être affiché dans un cadre du même site.
    headers: { 'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws://127.0.0.1:*; img-src 'self' data:; media-src 'self' data:; frame-ancestors 'self'" },
  });
  const table = await open('/admin/#cle=secret', () => localStorage.setItem('test.lg.muteSound', '1'), { width: 1100, height: 1500 });
  await table.waitForSelector('#status.online');
  assert.ok(!table.url().includes('secret'), 'la clé quitte l’adresse');
  await table.evaluate(() => { location.hash = 'cle=autre'; });
  await table.waitForFunction(() => !location.hash && Object.values(sessionStorage).includes('autre'), null, { timeout: 5000 });
  await table.selectOption('#tie', 'none');
  await adjust(table, 'expected', -3);
  await adjust(table, 'wolves', -1);
  await table.click('#create');
  const code = (await table.textContent('.invite strong'))!;
  const real = await phone(`/admin/?code=${code}`);
  await real.fill('#i-name', 'Ana');
  await real.click('#b-join');
  await table.getByText('Remplir avec 4 robots').click();
  await table.click('#advance');
  await real.getByText('Ta carte secrète').waitFor();
  await table.click('#test-bar summary');
  assert.equal(await table.locator('[data-robot]').count(), 4);
  await shot(table, 'mode-test');

  await table.locator('[data-robot]').first().click();
  const frame = table.frameLocator('#test-phones iframe');
  await frame.locator('#top-name').getByText('Robot 1').waitFor();
  const { players } = app.rooms.all()[0]!;
  const robot = players.byName('Robot 1')!;
  assert.notEqual(robot.connection, null);
  await table.waitForSelector('[data-robot][aria-pressed=true]');
  await table.reload();
  await frame.locator('#top-name').getByText('Robot 1').waitFor();
  await table.click('#test-bar summary');
  await table.locator('[data-robot]').first().click();
  await table.waitForSelector('#test-phones iframe', { state: 'detached' });
  for (let i = 0; robot.connection !== null || !robot.ready; i++) {
    assert.ok(i < 100, 'le robot reprend la main');
    await table.waitForTimeout(100);
  }
  await table.reload();
  await table.waitForSelector('[data-robot]', { state: 'attached' });
  assert.deepEqual(errors, []);
});
