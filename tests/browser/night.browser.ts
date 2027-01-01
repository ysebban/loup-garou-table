import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import type { Page } from 'playwright-core';
import { adjust, browse } from '../support/browser.ts';
import { Client, V, readyAll } from '../support/client.ts';

interface Probe { sockets: WebSocket[]; sent: string[]; blocked: boolean }

/** Coupe le son et garde les sockets, pour simuler une connexion morte ou un message inattendu. */
function instrument(): void {
  localStorage.setItem('lg.muteSound', '1');
  const Native = WebSocket;
  const probe = Object.assign(window, { sockets: [] as WebSocket[], sent: [] as string[], blocked: false });
  window.WebSocket = class extends Native {
    constructor(url: string | URL) {
      super(probe.blocked ? 'ws://127.0.0.1:9' : url);
      probe.sockets.push(this);
    }
    override send(data: string): void {
      if (this.onmessage) { probe.sent.push(data); super.send(data); }
    }
  };
}

/** Nuit de six joueurs, au rythme réel : le test fait expirer lui-même chaque étape. */
async function night(t: TestContext) {
  const session = await browse(t, { pace: 1, tickMs: 20 });
  const table = await session.open('/', instrument);
  await table.waitForSelector('#status.online');
  await table.selectOption('#tie', 'none');
  await adjust(table, 'expected', -2);
  await adjust(table, 'wolves', -1);
  for (const role of ['voyante', 'chasseur', 'salvateur']) await table.click(`[data-role=${role}]`);
  await table.click('#create');
  const code = await table.textContent('.invite strong');
  const phones = [];
  for (let i = 0; i < 6; i++) {
    const phone = await Client.open(session.port, 'player');
    await phone.ok({ t: 'join', ...V, code, name: `Nom${i}` }, 'joined');
    phones.push(phone);
  }
  await table.click('#advance');
  await readyAll(phones);
  const [room] = session.app.rooms.all();
  const { game, players } = room!;
  const expire = () => { game.state.until = Date.now(); };
  const called = async (title: string) => {
    await table.getByText(title, { exact: true }).waitFor();
    await table.click('#wake');
    await table.waitForSelector('#night-confirm, #life');
  };
  const choose = (name: string) => table.locator('[data-target]').filter({ hasText: name }).click();
  const villagers = players.all().filter((p) => p.role === 'villageois');
  await table.getByText('Le village s’endort', { exact: true }).waitFor();
  expire();
  return { ...session, table, phones, room: room!, game, players, villagers, expire, called, choose };
}

const hide = (page: Page, hidden: boolean) => page.evaluate((value) => {
  Object.defineProperty(document, 'hidden', { configurable: true, value });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

it('son coupé, Salvateur, potion de vie ; la saisie s’efface quand l’écran se cache ou expire', async (t) => {
  const { table, game, players, villagers, expire, called, choose, errors } = await night(t);
  const [guarded, victim] = villagers as [typeof villagers[0] & {}, typeof villagers[0] & {}];

  // Son coupé : l'appel passe sans attendre la voix ni l'échéance.
  await called('Le Salvateur');
  await choose(guarded.name);
  await hide(table, true);
  assert.equal(await table.innerHTML('#stage'), '', 'rien ne reste derrière un écran caché');
  await hide(table, false);
  assert.equal(await table.getAttribute(`[data-target="${guarded.id}"]`, 'aria-pressed'), 'true');
  await table.click('#night-confirm');
  await table.getByText(/Écran masqué/).waitFor();
  assert.ok(game.rules.some((rule) => rule.protects?.(guarded)));
  expire();

  await called('La meute');
  assert.equal(await table.locator('[data-target][aria-pressed=true]').count(), 0, 'le choix précédent est oublié');
  await choose(victim.name);
  await table.click('#night-confirm');
  await table.getByText(/Écran masqué/).waitFor();
  expire();

  await called('La Sorcière');
  await table.getByText(`La meute a attaqué ${victim.name}.`).waitFor();
  assert.equal(await table.locator('[data-target]').count(), 0, 'une seule question à la fois');
  await table.click('#let');
  await table.click('#back-life');
  await table.click('#life');
  await table.getByText(`Tu veux sauver ${victim.name}. Valide avec le bouton rouge.`).waitFor();
  // L'horloge de la page dépasse le délai alors que le serveur n'a encore rien envoyé.
  await table.evaluate(() => { const real = Date.now; Object.assign(window, { real }); Date.now = () => real() + 40_000; });
  await table.waitForFunction(() => document.querySelector('#stage')!.innerHTML === '');
  await table.evaluate(() => { Date.now = (window as unknown as { real: () => number }).real; });
  await hide(table, true);
  await hide(table, false);
  await table.getByText(`Sauver ${victim.name}, n’empoisonner personne`).waitFor();
  await table.click('#night-confirm');
  await table.getByText(/Écran masqué/).waitFor();
  expire();
  await table.getByText('Avant l’aube', { exact: true }).waitFor();
  expire();
  await table.getByText('Aube', { exact: true }).waitFor();
  assert.ok(players.all().every((p) => p.alive), 'la victime est sauvée');
  assert.equal(game.effects.healed, true);
  assert.deepEqual(errors, []);
});

it('socket morte au réveil du loup : la reprise rend le bouton utilisable ; coupure : la nuit quitte l’écran', async (t) => {
  const { table, choose, called, villagers, expire, game, errors } = await night(t);
  await called('Le Salvateur');
  await choose(villagers[0]!.name);
  await table.evaluate(() => { const p = window as unknown as Probe; p.blocked = true; p.sockets.at(-1)!.close(); });
  await table.getByText('Reconnexion de la tablette…').waitFor();
  assert.equal(await table.locator('[data-target]').count(), 0);
  await table.evaluate(() => { (window as unknown as Probe).blocked = false; });
  await table.waitForSelector('#night-confirm');
  expire();
  await table.getByText(/Écran masqué/).waitFor();
  expire();

  await table.getByText('La meute', { exact: true }).waitFor();
  await table.waitForSelector('#wake');
  await table.evaluate(() => {
    (window as unknown as Probe).sockets.at(-1)!.onmessage = null;
    window.dispatchEvent(new Event('online'));
  });
  await table.click('#wake');
  assert.equal(await table.isDisabled('#wake'), true);
  await table.waitForFunction(() => document.querySelector<HTMLButtonElement>('#wake')?.disabled === false);
  await table.click('#wake');
  await table.waitForSelector('#night-confirm');
  assert.equal(game.state.current?.stage, 'acting');

  // Message hors contrat : ignoré, et la page le dit.
  await table.evaluate(() => {
    const socket = (window as unknown as Probe).sockets.at(-1)!;
    socket.onmessage!(new MessageEvent('message', { data: JSON.stringify({ t: 'pong', role: 'voyante' }) }));
  });
  await table.getByText('Cette page n’est plus à jour. Rechargez-la.').waitFor();
  assert.deepEqual(errors, []);
});

it('création partie sur une socket morte : le bouton redevient actif', async (t) => {
  const { open } = await browse(t);
  const table = await open('/', instrument);
  await table.waitForSelector('#status.online');
  await table.selectOption('#tie', 'none');
  await table.evaluate(() => {
    (window as unknown as Probe).sockets.at(-1)!.onmessage = null;
    window.dispatchEvent(new Event('online'));
  });
  await table.click('#create');
  assert.equal(await table.isDisabled('#create'), true);
  await table.waitForSelector('#create:enabled');
  await table.click('#create');
  await table.waitForSelector('.invite');
});

it('onglet bridé : une minute entre deux minuteries ne coupe pas une connexion saine, une connexion morte est reprise', async (t) => {
  const { open } = await browse(t);
  const page = await open('/');
  await page.clock.install();
  await page.addInitScript(instrument);
  await page.reload();
  await page.waitForSelector('#status.online');
  const count = () => page.evaluate(() => (window as unknown as Probe).sockets.length);
  const minute = async () => { await page.clock.fastForward(60_000); await page.waitForTimeout(150); };
  for (let i = 0; i < 3; i++) await minute();
  assert.equal(await count(), 1);
  await page.evaluate(() => { (window as unknown as Probe).sockets[0]!.onmessage = null; });
  await minute();
  await minute();
  assert.equal(await count(), 2);
});
