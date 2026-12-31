import assert from 'node:assert/strict';
import { it } from 'node:test';
import { browse } from '../support/browser.ts';
import { Client, V, setup } from '../support/client.ts';

it('téléphone : carte tenue pendant qu’un autre confirme, pause, tir du Chasseur, onglet remplacé', async (t) => {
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
  await page.getByText('Ta carte secrète').waitFor();
  const me = players.all()[HUNTER]!;
  assert.equal(me.role, 'chasseur');

  // Un simple appui donne le focus au sceau ; le suivant doit tenir malgré les messages reçus.
  await page.click('#card');
  await page.locator('#card').hover();
  await page.mouse.down();
  await page.waitForSelector('#card-face h2');
  const { turn } = game.state;
  for (const other of others) await other.ok({ t: 'act', turn, kind: 'ready' }, 'personal');
  await page.waitForTimeout(200);
  assert.equal(await page.textContent('#card-face h2'), 'Chasseur');
  await page.mouse.up();
  assert.equal(await page.innerHTML('#card-face'), '');

  await others[0]!.close();
  await page.getByText('En pause', { exact: true }).waitFor();
  const back = await Client.open(port, 'player');
  await back.ok({ t: 'join', ...V, code, token: others[0]!.token }, 'joined');
  await page.getByText('Ta carte secrète').waitFor();
  await page.click('#b-action');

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
