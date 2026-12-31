import assert from 'node:assert/strict';
import { it } from 'node:test';
import { browse } from '../support/browser.ts';
import { Client, V, setup } from '../support/client.ts';

/** WAV silencieux de 100 ms. */
function sound(): string {
  const b = Buffer.alloc(844, 128);
  b.write('RIFF'); b.writeUInt32LE(836, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(800, 40);
  return `data:audio/wav;base64,${b.toString('base64')}`;
}

it('au salon, le téléphone fait écouter son prénom et le corrige sans changer le nom affiché', async (t) => {
  let works = true;
  const { app, port, open, shot, errors } = await browse(t, { speak: async () => (works ? sound() : null) });
  const tablet = await Client.open(port, 'tablet');
  const { code } = await tablet.ok({ t: 'create', ...V, config: setup }, 'display');
  const page = await open(`/?code=${code}`, () => {
    const plays: number[] = [];
    Object.assign(window, { plays });
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function () { plays.push(1); return play.call(this); };
  }, { width: 390, height: 844 });
  await page.fill('#i-name', 'Lina');
  await page.click('#b-join');
  await page.getByRole('button', { name: 'Écouter mon prénom' }).click();
  assert.equal(await page.inputValue('#i-spoken'), 'Lina');
  await page.click('#b-hear');
  await page.waitForFunction(() => (window as unknown as { plays: number[] }).plays.length === 1);
  await shot(page, 'prenom');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await page.fill('#i-spoken', 'Li na');
  await page.click('#b-spoken');
  await page.getByText('C’est noté. Écoute le résultat.').waitFor();
  const [player] = app.rooms.all()[0]!.players.all();
  assert.deepEqual([player!.name, player!.spoken], ['Lina', 'Li na']);
  await page.locator('#roster-list').getByText('Lina').waitFor();

  works = false;
  await page.fill('#i-spoken', 'Raté');
  await page.click('#b-spoken');
  await page.getByText(/Estelle n’y arrive pas/).waitFor();
  assert.equal(player!.spoken, 'Li na');
  assert.ok(await page.isEnabled('#b-hear'));
  assert.deepEqual(errors, []);
});

it('sans la voix, rien n’apparaît', async (t) => {
  const { port, phone, errors } = await browse(t);
  const tablet = await Client.open(port, 'tablet');
  const { code } = await tablet.ok({ t: 'create', ...V, config: setup }, 'display');
  const page = await phone(`/?code=${code}`);
  await page.fill('#i-name', 'Ana');
  await page.click('#b-join');
  await page.getByText('sur 5 joueurs').waitFor();
  assert.equal(await page.isVisible('#b-action'), false);
  await page.click('#b-roster');
  assert.equal(await page.isVisible('#f-name'), false);
  assert.deepEqual(errors, []);
});

it('prénom : une ancienne lecture interrompue ne remplace pas la confirmation', async (t) => {
  const { port, open, errors } = await browse(t, { speak: async () => sound() });
  const tablet = await Client.open(port, 'tablet');
  const { code } = await tablet.ok({ t: 'create', ...V, config: setup }, 'display');
  const page = await open(`/?code=${code}`, () => {
    HTMLMediaElement.prototype.play = () => new Promise<void>((_, reject) => {
      window.addEventListener('interrupt', () => reject(new DOMException('Pause', 'AbortError')), { once: true });
    });
  }, { width: 320, height: 568 });
  await page.fill('#i-name', 'Léa');
  await page.click('#b-join');
  await page.getByRole('button', { name: 'Écouter mon prénom' }).click();
  await page.click('#b-hear');
  await page.fill('#i-spoken', 'Lé ah');
  await page.click('#b-spoken');
  await page.getByText('C’est noté. Écoute le résultat.').waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('interrupt')));
  assert.equal(await page.textContent('#name-status'), 'C’est noté. Écoute le résultat.');
  assert.deepEqual(errors, []);
});
