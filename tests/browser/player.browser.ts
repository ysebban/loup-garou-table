import assert from 'node:assert/strict';
import { it } from 'node:test';
import { browse, readCard } from '../support/browser.ts';
import { Client, V, setup } from '../support/client.ts';

it('téléphone : carte ouverte pendant qu’un autre confirme, double appui, absence, tir du Chasseur, onglet remplacé', async (t) => {
  const { app, port, phone: openPhone, errors } = await browse(t, { pace: 1, tickMs: 20 });
  const tablet = await Client.open(port, 'tablet');
  const { code } = await tablet.ok({ t: 'create', ...V, config: { ...setup, roles: ['chasseur'] } }, 'display');
  // Avec le tirage fixe, les places suivent l'ordre du paquet : on assoit le navigateur à celle du Chasseur.
  const [room] = app.rooms.all();
  const { game, players } = room!;
  const others: (Client & { token: string })[] = [];
  const HUNTER = 1;
  const sit = async (i: number) => {
    const other = await Client.open(port, 'player');
    const { token } = await other.ok({ t: 'join', ...V, code, name: `Nom${i}` }, 'joined');
    others.push(Object.assign(other, { token }));
  };
  await sit(0);
  const page = await openPhone(`/?code=${code}`);
  await page.fill('#i-name', 'Ana');
  await page.click('#b-join');
  await page.getByText('sur 5 joueurs').waitFor();
  for (const i of [2, 3, 4]) await sit(i);
  tablet.send({ t: 'advance', turn: 1, stage: null });
  await page.getByText('Ta carte secrète').waitFor();
  const me = players.all()[HUNTER]!;
  assert.equal(me.role, 'chasseur');

  // Un double appui ouvre la carte sans la refermer, et n'ouvre pas de menu. Elle reste ouverte malgré les messages reçus.
  await page.dblclick('#card', { delay: 20 });
  await page.waitForSelector('#card-face h2');
  assert.ok(await page.evaluate(() => !document.querySelector('#card-face')!.dispatchEvent(new Event('contextmenu', { bubbles: true, cancelable: true }))));
  const { turn } = game.state;
  for (const other of others) await other.ok({ t: 'act', turn, kind: 'ready' }, 'personal');
  await page.waitForTimeout(200);
  assert.equal(await page.textContent('#card-face h2'), 'Chasseur');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await page.innerHTML('#card-face'), '', 'la carte se cache quand la page n’est plus devant');
  assert.equal(me.ready, false, 'seul « Cacher » confirme la lecture');

  // Un téléphone absent ne met pas la table en pause.
  await others[0]!.close();
  await tablet.wait((m) => m.players?.some((p: any) => !p.online), tablet.messages.length - 1);
  assert.equal(await page.textContent('#p-title'), 'Ta carte secrète');
  await readCard(page);

  // Le dernier onglet garde la place ; l'ancien oublie la carte.
  await tablet.table('NIGHT');
  const wolf = players.all()[0]!;
  const expire = async (from: string) => {
    const seen = tablet.messages.length;
    assert.equal(game.state.phase === 'NIGHT' ? game.state.current?.stage : game.state.phase, from);
    game.state.until = Date.now();
    return tablet.wait((m) => m.t === 'table', seen);
  };
  await expire('rest');
  const input = (kind: string, more = {}) => tablet.ok({ t: 'night_input', turn: game.state.turn, kind, ...more }, 'table');
  await input('spoken');
  await input('wake');
  await input('loups', { target: me.id });
  await expire('covered');
  while (game.state.phase === 'NIGHT') await expire(game.state.current!.stage);
  await expire('REPORT');
  assert.equal(game.state.phase, 'HUNTER');

  await page.getByText('Ouvrir en privé').click();
  await page.waitForSelector('.ballot');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.getByText('Ouvrir en privé').waitFor();
  assert.equal(await page.innerHTML('#vote-list'), '', 'les noms quittent la page');
  await page.click('#b-action');
  await page.locator('.ballot').filter({ hasText: wolf.name }).click();
  await page.click('#vote-confirm');
  await tablet.wait((m) => m.players?.some((p: any) => p.id === wolf.id && !p.alive));

  const second = await page.context().newPage();
  await second.goto(page.url());
  await second.waitForSelector('#card');
  await page.getByText('Partie ouverte ailleurs').waitFor();
  assert.equal(await page.innerHTML('#card-face'), '', 'la carte quitte l’onglet remplacé');
  assert.deepEqual(errors, []);
});
