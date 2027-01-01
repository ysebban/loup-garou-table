import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import type { Page } from 'playwright-core';
import { LINE_IDS } from '../../src/narration/narration.lines.ts';
import { browse } from '../support/browser.ts';
import { Client, V, seat, setup } from '../support/client.ts';

/** WAV PCM synthétique de 100 ms. Aucun micro ni fichier personnel. */
function sound(): Buffer {
  const b = Buffer.alloc(844, 128);
  b.write('RIFF'); b.writeUInt32LE(836, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(800, 40);
  return b;
}
type Plays = Window & { plays: number[] };
const played = (page: Page, count: number) =>
  page.waitForFunction((n) => (window as unknown as Plays).plays.length >= n, count);

it('voix commune : test dans le salon, enchaînement, prise manquante, reprise de page', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'lg-audio-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const id of ['cards', 'sleep', 'voyante', 'voyanteEnd', 'loups']) writeFileSync(join(directory, `${id}.wav`), sound());
  const { open, port, errors } = await browse(t, { narrationDirs: [directory], pace: 0.1, tickMs: 10 });
  unlinkSync(join(directory, 'sleep.wav')); // déjà chargé une fois au démarrage

  await Promise.all([false, true].map(async (resume) => {
    const page = await open('/', () => {
      const plays: number[] = [];
      Object.assign(window, { plays });
      speechSynthesis.speak = () => { throw Error('Voix de l’appareil'); };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer && this.buffer.duration > 0.09 && this.buffer.duration < 0.11) plays.push(performance.now());
        return start.apply(this, args);
      };
    });
    await page.waitForSelector('#status.online');
    await page.selectOption('#tie', 'none');
    await page.click('#create');
    const code = await page.textContent('.invite strong');
    if (resume) {
      await page.reload();
      await page.waitForSelector('.invite');
      await page.click('.invite strong');
    }
    await page.click('#test-voice');
    await played(page, 1);
    await page.evaluate(() => { (window as unknown as Plays).plays.length = 0; });

    const phones = await Promise.all(Array.from({ length: 8 }, () => Client.open(port, 'player')));
    phones.forEach((phone, i) => phone.send({ t: 'join', ...V, code, name: `Joueur${i}` }));
    await page.click('#advance');
    for (const phone of phones) {
      const { table } = await phone.wait((m) => m.table?.phase === 'CARDS' && !m.table.paused);
      phone.send({ t: 'act', turn: table.turn, kind: 'ready' });
    }
    await played(page, 4);
    await page.getByText('La Sorcière', { exact: true }).waitFor();
    await page.getByText(/Audio indisponible/).waitFor();
    for (const phone of phones) assert.ok(!phone.messages.some((m) => m.t === 'narration' || m.t === 'error'));
  }));
  assert.deepEqual(errors, []);
});

it('couper le son arrête l’annonce entre deux prises, et la nuit continue', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'lg-audio-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const id of ['cards', 'sleep', 'voyante', 'voyanteEnd', 'loups']) writeFileSync(join(directory, `${id}.wav`), sound());
  const { app, open, port, errors } = await browse(t, { narrationDirs: [directory], pace: 1, tickMs: 20 });
  const { tablet, room, phones } = await seat(port, { ...setup, roles: ['voyante'] });
  await tablet.close();
  const page = await open('/mj', () => {
    const plays: number[] = [];
    Object.assign(window, { plays });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && this.buffer.duration > 0.09 && this.buffer.duration < 0.11) plays.push(performance.now());
      return start.apply(this, args);
    };
  });
  await page.evaluate(([code, key]) => sessionStorage.setItem(`lg.key.${code}`, key!), [room.code, room.tabletKey]);
  await page.goto(`${page.url().split('?')[0]}?table=${room.code}`);
  await page.click('#repeat');
  const { game } = app.rooms.all()[0]!;
  for (const phone of phones) await phone.ok({ t: 'act', turn: game.state.turn, kind: 'ready' }, 'personal');
  const until = async (step: string, stage: string) => {
    const limit = Date.now() + 5000;
    while (game.state.current?.step !== step || game.state.current.stage !== stage) {
      assert.ok(Date.now() < limit, `${step} ${stage} attendu`);
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  const expire = () => { game.state.until = Date.now(); };
  await until('sleep', 'rest');
  expire();
  await until('voyante', 'waiting');
  // La fin de l'appel précédent et l'appel de la meute s'enchaînent : on coupe pendant la première prise.
  await page.evaluate(() => {
    const { plays } = window as unknown as Plays;
    plays.length = 0;
    const push = plays.push.bind(plays);
    plays.push = (...values) => { setTimeout(() => document.querySelector<HTMLElement>('#sound')!.click()); return push(...values); };
  });
  expire();
  await until('loups', 'calling');
  await played(page, 1);
  await page.waitForTimeout(400);
  assert.deepEqual([game.state.clips.length, await page.evaluate(() => (window as unknown as Plays).plays.length)], [2, 1]);
  assert.deepEqual(errors, []);
});

it('un prénom reste à l’écran : élection et élimination ont leur prise, jamais la voix de l’appareil', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'lg-audio-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const id of LINE_IDS) writeFileSync(join(directory, `${id}.wav`), sound());
  const { app, open, port, errors } = await browse(t, { narrationDirs: [directory], pace: 1, tickMs: 20 });
  const { tablet, room, phones } = await seat(port, { ...setup, electMayor: true });
  await tablet.close();
  const page = await open('/mj', () => {
    const plays: number[] = [];
    Object.assign(window, { plays });
    speechSynthesis.speak = () => { throw Error('Voix de l’appareil'); };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && this.buffer.duration > 0.09 && this.buffer.duration < 0.11) plays.push(performance.now());
      return start.apply(this, args);
    };
  });
  await page.evaluate(([code, key]) => sessionStorage.setItem(`lg.key.${code}`, key!), [room.code, room.tabletKey]);
  await page.goto(`${page.url().split('?')[0]}?table=${room.code}`);
  await page.locator('.collective h1').waitFor();
  const { game } = app.rooms.all()[0]!;
  for (const phone of phones) await phone.ok({ t: 'act', turn: game.state.turn, kind: 'ready' }, 'personal');
  const reach = async (phase: string) => {
    const limit = Date.now() + 15_000;
    while (game.state.phase !== phase) {
      assert.ok(Date.now() < limit, `${phase} attendu`);
      if (game.state.phase !== 'CARDS') game.state.until = Date.now();
      await new Promise((r) => setTimeout(r, 40));
    }
  };
  const heard = async (title: string, clips: string[]) => {
    assert.deepEqual(game.state.clips, clips);
    await page.getByRole('heading', { name: title, exact: true }).waitFor();
    await page.evaluate(() => { (window as unknown as Plays).plays.length = 0; });
    await page.click('#repeat');
    await played(page, clips.length);
  };
  /** Tout le monde désigne la même personne, qui en désigne une autre. */
  const elect = () => {
    const [target, ...others] = game.players.alive();
    for (const player of [target!, ...others]) game.ballots.cast(player.id, player === target ? others[0]!.id : target!.id);
    return target!.name;
  };

  await reach('VOTE');
  await heard(game.state.title, ['election']);
  const mayor = elect();
  await reach('DEBATE');
  await page.getByText(`${mayor} devient maire.`).first().waitFor();
  await heard(game.state.title, ['mayor', 'debate']);
  await reach('VOTE');
  const target = elect();
  await reach('REPORT');
  await page.getByText(`Hors jeu — ${target}.`).first().waitFor();
  await heard(game.state.title, ['outOne']);
  assert.deepEqual(errors, []);
});
