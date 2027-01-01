import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import type { Page } from 'playwright-core';
import type { BankData } from '../../web/narration/chaos/bank.ts';
import { type SceneZones, zoneAt } from '../../web/narration/chaos/zones.ts';
import { browse } from '../support/browser.ts';
import { Client, V } from '../support/client.ts';

/** WAV silencieux. Sa durée le distingue des autres sons de la page. */
function sound(seconds: number): Buffer {
  const size = seconds * 8000;
  const b = Buffer.alloc(44 + size, 128);
  b.write('RIFF'); b.writeUInt32LE(36 + size, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(size, 40);
  return b;
}
const ARRIVAL = 5;
const NIGHT = 1.5;
const settings = { night: [0.4, 0.5], event: 1, rest: 1, reactions: 9, rareEvery: 99, legendaryOneIn: 99 } as const;
const line = (id: string, category: string, context: string, seconds: number): BankData['lines'][number] => ({
  id, category, contexts: [context], conditions: [], levels: ['modere', 'chaos'], rarity: 'commune', takes: { estelle: { url: `assets/${id}.m4a`, seconds } },
});
const BANK: BankData = {
  settings: { modere: settings, chaos: settings },
  categories: [{ id: 'salon-arrivee', file: 'salon-arrivee', draw: 'file' }, { id: 'nuit-village', file: 'nuit', draw: 'file' }],
  lines: [...[1, 2, 3].map((n) => line(`arrivee-${n}`, 'salon-arrivee', 'LOBBY', ARRIVAL)), ...[1, 2, 3].map((n) => line(`nuit-${n}`, 'nuit-village', 'NIGHT:creneau', NIGHT))],
};
type Watched = Window & { sounds: { seconds: number; started: number; stopped?: number }[] };
const sounds = (page: Page, seconds: number) => page.evaluate((wanted) =>
  (window as unknown as Watched).sounds.filter((s) => Math.abs(s.seconds - wanted) < 0.05), seconds);
const until = (page: Page, seconds: number, count: number) => page.waitForFunction(([wanted, n]) =>
  (window as unknown as Watched).sounds.filter((s) => Math.abs(s.seconds - wanted!) < 0.05).length >= n!, [seconds, count] as const);

function listen(): void {
  const list: Watched['sounds'] = [];
  const known = new WeakMap<AudioBufferSourceNode, Watched['sounds'][number]>();
  Object.assign(window, { sounds: list });
  const { start, stop } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const entry = { seconds: this.buffer?.duration ?? 0, started: performance.now() };
    known.set(this, entry);
    list.push(entry);
    return start.apply(this, args);
  };
  AudioBufferSourceNode.prototype.stop = function (...args) {
    const entry = known.get(this);
    if (entry) entry.stopped ??= performance.now();
    return stop.apply(this, args);
  };
}

async function table(page: Page): Promise<string> {
  await page.waitForSelector('#status.online');
  await page.selectOption('#tie', 'none');
  await page.click('#create');
  return (await page.textContent('.invite strong'))!;
}

const pick = (level: string) => `#mixer [name=chaos][value=${level}]`;

it('réglage du narrateur : trois choix et rien d’autre, dans la seule voix du jeu', async (t) => {
  const { open, errors, shot } = await browse(t);
  const page = await open('/', listen);
  await table(page);
  await page.click('#mix');
  assert.deepEqual(await page.locator('#mixer label b').allInnerTexts(), ['Seulement narration', 'Léger', 'Full Chaos']);
  assert.equal(await page.locator('#mixer :is(input, select)').count(), 3);
  assert.ok(await page.isChecked(pick('modere')));
  await page.getByText('Full Chaos', { exact: true }).click();
  await shot(page, 'audio');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.click('#mix');
  assert.ok(await page.isChecked(pick('chaos')));

  const bank: BankData = await page.evaluate(async () => (await fetch('/chaos.json')).json());
  assert.deepEqual([...new Set(bank.lines.flatMap(({ takes }) => Object.keys(takes)))], ['estelle']);
  const take = bank.lines.find(({ levels }) => levels.includes('chaos'))!.takes.estelle!;
  assert.ok(take.seconds > 0);
  const audio = await page.request.get(new URL(take.url, page.url()).href);
  assert.ok(audio.ok());
  assert.equal((await audio.body()).toString('ascii', 4, 8), 'ftyp');
  assert.deepEqual(errors, []);
});

it('sans réplique enregistrée, rien ne change : le réglage reste caché', async (t) => {
  const { open, errors } = await browse(t);
  const page = await open('/', listen);
  await page.route('**/chaos.json', (route) => route.fulfill({ json: { settings: BANK.settings, categories: [], lines: [] } }));
  await page.reload();
  await table(page);
  await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#mix'), false);
  assert.deepEqual(errors, []);
});

it('salon et nuit : une réplique à la fois, coupée net par le bouton Son, le réglage ou l’étape suivante', async (t) => {
  const { open, port, errors, shot } = await browse(t, { pace: 0.2, tickMs: 10 });
  const page = await open('/', listen);
  await page.route('**/chaos.json', (route) => route.fulfill({ json: BANK }));
  await page.route('**/assets/*.m4a', (route) =>
    route.fulfill({ body: sound(route.request().url().includes('nuit') ? NIGHT : ARRIVAL), contentType: 'audio/wav' }));
  await page.reload();
  const code = await table(page);
  const phones: Client[] = [];
  const join = async (name: string) => {
    const phone = await Client.open(port, 'player');
    phones.push(phone);
    phone.send({ t: 'join', ...V, code, name });
    await phone.wait((m) => m.table?.phase);
  };

  await join('Ana');
  await until(page, ARRIVAL, 1);
  await join('Bob'); // Arrivée pendant une réplique : elle ne s'ajoute pas.
  await page.waitForTimeout(300);
  assert.equal((await sounds(page, ARRIVAL)).length, 1);
  const muted = await page.evaluate(() => { const at = performance.now(); document.querySelector<HTMLElement>('#sound')!.click(); return at; });
  const [first] = await sounds(page, ARRIVAL);
  assert.ok(first!.stopped! - muted < 100, 'coupée en moins de 100 ms');
  await join('Cléo'); // Son coupé : silence.
  await page.click('#sound');

  await page.click('#mix');
  assert.ok(await page.isChecked(pick('modere')));
  await page.waitForTimeout(400);
  await shot(page, 'chaos-reglage');
  await page.check(pick('desactive'));
  await page.click('#mixer button');
  await join('Dan');
  await page.waitForTimeout(300);
  assert.equal((await sounds(page, ARRIVAL)).length, 1);
  await page.reload(); // Le choix et le tour de rôle restent sur la tablette.
  await page.waitForSelector('.invite');
  await page.click('#mix');
  assert.ok(await page.isChecked(pick('desactive')));
  await page.check(pick('chaos'));
  await page.click('#mixer button');
  while (phones.length < 7) await join(`Joueur${phones.length}`);
  await until(page, ARRIVAL, 1);
  assert.equal((await sounds(page, ARRIVAL)).length, 1);
  const notes = await page.evaluate(() => localStorage.getItem('lg.chaos.memoire')!);
  assert.equal(JSON.parse(notes).files['salon-arrivee'].heard.length, 2);
  assert.ok(!/Ana|Bob|Joueur/.test(notes), 'aucun prénom');

  await join('Dernière');
  await page.click('#advance');
  for (const phone of phones) {
    const { table: cards } = await phone.wait((m) => m.table?.phase === 'CARDS' && !m.table.paused);
    phone.send({ t: 'act', turn: cards.turn, kind: 'ready' });
  }
  await page.waitForSelector('body.in-night');
  await until(page, NIGHT, 3);
  const spoken = await sounds(page, NIGHT);
  for (const [i, one] of spoken.entries()) {
    const next = spoken[i + 1];
    if (next) assert.ok(next.started >= Math.min(one.stopped ?? Infinity, one.started + NIGHT * 1000 - 50), 'jamais deux à la fois');
  }
  assert.deepEqual(errors, []);
});

it('gestes : le décor répond au salon, un bouton non, et la nuit n’écoute personne', async (t) => {
  const { open, port, errors } = await browse(t, { pace: 0.2, tickMs: 10 });
  const page = await open('/', () => {
    // Écouteurs de contact posés sur la page, hors de ceux qui ne servent qu'une fois à débloquer le son.
    const listening = new Set<string>();
    Object.assign(window, { listening });
    const { addEventListener: add, removeEventListener: remove } = Document.prototype;
    document.addEventListener = function (this: Document, name: string, handler: EventListener, options?: AddEventListenerOptions) {
      if (name.startsWith('pointer') && !options?.once) listening.add(name);
      return add.call(this, name, handler, options);
    } as typeof document.addEventListener;
    document.removeEventListener = function (this: Document, name: string, handler: EventListener) {
      listening.delete(name);
      return remove.call(this, name, handler);
    } as typeof document.removeEventListener;
  });
  const touching: BankData = {
    settings: BANK.settings,
    categories: ['lune-libre', 'tape-simple', 'qr'].map((id) => ({ id, file: id, draw: 'file' as const })),
    lines: ['lune-libre', 'tape-simple', 'qr'].flatMap((id) => [1, 2, 3, 4].map((n) => line(`${id}-${n}`, id, 'LOBBY', 0.3))),
  };
  const asked: string[] = [];
  await page.route('**/chaos.json', (route) => route.fulfill({ json: touching }));
  await page.route('**/assets/*.m4a', (route) => {
    asked.push(route.request().url().replace(/^.*\/|-\d\.m4a$/g, ''));
    return route.fulfill({ body: sound(0.3), contentType: 'audio/wav' });
  });
  await page.reload();
  const code = await table(page);
  await page.waitForTimeout(500);
  const tap = async (x: number, y: number) => { asked.length = 0; await page.mouse.click(x, y); await page.waitForTimeout(1700); return asked.join(); };
  // Un point où la lune se voit : son centre est caché par l'église.
  const frame = await page.evaluate(() => {
    const { left, top, width } = document.querySelector('#decor .decor__layer:last-child .decor__frame')!.getBoundingClientRect();
    return { left, top, width };
  });
  const scene = JSON.parse(readFileSync(new URL('../../web/decor/zones/salon.json', import.meta.url), 'utf8')) as SceneZones;
  const moon = Array.from({ length: 1100 }, (_, x) => x).find((x) => zoneAt(scene, frame, x - 10, 100) === 'lune' && zoneAt(scene, frame, x + 10, 100) === 'lune')!;
  assert.equal(await tap(moon, 100), 'lune-libre');
  const poster = (await page.locator('.invite').boundingBox())!;
  assert.equal(await tap(poster.x + poster.width / 2, poster.y + poster.height / 2), 'qr');
  asked.length = 0;
  await page.click('#mix');
  await page.click('#mixer button');
  await page.waitForTimeout(400);
  assert.equal(asked.join(), '', 'un bouton fait seulement son travail');
  assert.deepEqual(await page.evaluate(() => [...(window as unknown as { listening: Set<string> }).listening].sort()), ['pointercancel', 'pointerdown', 'pointermove', 'pointerup']);

  const phones = await Promise.all(Array.from({ length: 8 }, () => Client.open(port, 'player')));
  phones.forEach((phone, i) => phone.send({ t: 'join', ...V, code, name: `Joueur${i}` }));
  await page.click('#advance');
  for (const phone of phones) {
    const { table: cards } = await phone.wait((m) => m.table?.phase === 'CARDS' && !m.table.paused);
    phone.send({ t: 'act', turn: cards.turn, kind: 'ready' });
  }
  await page.waitForSelector('body.in-night');
  assert.deepEqual(await page.evaluate(() => [...(window as unknown as { listening: Set<string> }).listening]), [], 'la nuit, plus aucun écouteur');
  assert.deepEqual(errors, []);
});
