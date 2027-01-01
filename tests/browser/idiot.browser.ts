import assert from 'node:assert/strict';
import { it } from 'node:test';
import { browse } from '../support/browser.ts';
import { Client, V, setup } from '../support/client.ts';

it('Idiot du village : gracié, il reste en jeu, et la tablette n’attend plus son bulletin', async (t) => {
  const { app, open, phone, port, shot, errors } = await browse(t, { pace: 1, tickMs: 15 });
  const tablet = await Client.open(port, 'tablet');
  const room = await tablet.ok({ t: 'create', ...V, config: { ...setup, expected: 6, tie: 'none', roles: ['idiot'] } }, 'display');
  const mine = await phone(`/?code=${room.code}`);
  await mine.fill('#i-name', 'Basile');
  await mine.click('#b-join');
  for (const name of ['Lou', 'Éva', 'Noé', 'Ana', 'Max']) await (await Client.open(port, 'player')).ok({ t: 'join', ...V, code: room.code, name }, 'joined');
  tablet.send({ t: 'advance', turn: 1, stage: null });
  await mine.getByText('Ta carte secrète').waitFor();
  const { game, players } = app.rooms.all()[0]!;
  const all = players.all();
  const basile = all.find(({ name }) => name === 'Basile')!;
  const others = all.filter((p) => p !== basile);
  others.forEach((player, i) => { player.role = i ? 'villageois' : 'loup-garou'; });
  basile.role = 'idiot';
  for (const player of all) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
  const until = async (phase: string) => {
    for (const limit = Date.now() + 8000; game.state.phase !== phase;) {
      assert.ok(Date.now() < limit, phase);
      game.state.until = Date.now();
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  await until('VOTE');
  for (const player of others) game.act(player, { t: 'act', turn: game.state.turn, kind: 'vote', target: basile.id });
  await mine.click('#b-action');
  await mine.locator('.ballot').filter({ hasText: others[0]!.name }).click();
  await mine.click('#vote-confirm'); // le dernier bulletin clôt le vote
  await mine.locator('#p-text').getByText(/Basile est l’Idiot du village/).waitFor();
  await until('NIGHT');
  await until('VOTE');
  await mine.getByText('Le village t’a retiré ton droit de vote. Tu peux encore débattre.').waitFor();
  assert.equal(await mine.isVisible('#b-action'), false);
  await shot(mine, 'idiot');
  await mine.click('#b-roster');
  await mine.locator('#roster-list li').filter({ hasText: 'Basile' }).getByText('toi, ne vote plus').waitFor();

  await tablet.close();
  const page = await open('/mj');
  await page.evaluate(([code, key]) => sessionStorage.setItem(`lg.key.${code}`, key!), [room.code, room.tabletKey]);
  await page.goto(`${page.url().split('?')[0]}?table=${room.code}`);
  await page.getByText('0 / 5 bulletins reçus').waitFor();
  await page.waitForTimeout(500);
  await shot(page, 'idiot-vote');
  assert.deepEqual(errors, []);
});
