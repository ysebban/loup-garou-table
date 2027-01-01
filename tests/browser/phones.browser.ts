import assert from 'node:assert/strict';
import { it } from 'node:test';
import { adjust, browse } from '../support/browser.ts';
import { Client, V } from '../support/client.ts';

it('nuit au téléphone : la meute vote, second tour après une égalité, puis l’écran s’éteint', async (t) => {
  const { app, port, open, shot, errors } = await browse(t, { pace: 1, tickMs: 20 });
  const table = await open('/', () => localStorage.setItem('lg.muteSound', '1'));
  await table.waitForSelector('#status.online');
  await table.click('[data-mj=human]');
  assert.equal(await table.isVisible('#phones'), false, 'pas avec un MJ humain');
  await table.click('[data-mj=auto]');
  await table.selectOption('#tie', 'none');
  await table.selectOption('#phones', 'yes');
  await shot(table, 'nuit-telephone-reglages');
  await adjust(table, 'expected', -1);
  for (const role of ['voyante', 'sorciere', 'chasseur']) await table.click(`[data-role=${role}]`);
  await table.click('#create');
  const code = (await table.textContent('.invite strong'))!;

  // Tirage fixe : les deux premières places sont les loups.
  type Probe = { socket: WebSocket; errors: string[] };
  const wolf = await open(`/?code=${code}`, () => {
    const probe = window as unknown as Probe;
    probe.errors = [];
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL) {
        super(url);
        probe.socket = this;
        this.addEventListener('message', ({ data }) => {
          const message = JSON.parse(data);
          if (message.t === 'error') probe.errors.push(message.code);
        });
      }
    };
  }, { width: 390, height: 844 }, true);
  await wolf.fill('#i-name', 'Ana');
  await wolf.click('#b-join');
  await wolf.getByText('sur 7 joueurs').waitFor();
  const others: Client[] = [];
  for (let i = 1; i < 7; i++) {
    const other = await Client.open(port, 'player');
    await other.ok({ t: 'join', ...V, code, name: `Nom${i}` }, 'joined');
    others.push(other);
  }
  await table.click('#advance');
  await wolf.getByText('Ta carte secrète').waitFor();
  const { game, players } = app.rooms.all()[0]!;
  for (const player of players.all()) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
  game.state.until = Date.now();

  const [mate, villager] = others as [Client, Client];
  const vote = async (name: string) => {
    await wolf.locator('#v-act [data-target]').filter({ hasText: name }).click();
    await wolf.click('#night-confirm');
  };
  const target = (name: string) => players.byName(name)!.id;
  await wolf.waitForSelector('#v-act [data-target]');
  assert.equal(await wolf.locator('#v-act [data-target]').count(), 5, 'aucun loup dans la liste');
  assert.equal(await table.locator('[data-target], #wake').count(), 0, 'la tablette ne montre pas le choix');
  await shot(wolf, 'nuit-telephone-vote');
  const ballot = { t: 'night_input', turn: game.state.turn, kind: 'loups', target: target('Nom5') };
  await villager.refused(ballot, 'FORBIDDEN');
  const before = mate.messages.length;
  await vote('Nom5');
  await wolf.getByText('C’est noté. Tu peux encore changer.').waitFor();
  await wolf.getByText('1 loup a choisi sur 2').waitFor();
  await shot(wolf, 'nuit-telephone-note');
  await vote('Nom3');
  await wolf.waitForFunction(() => document.querySelector('#night-confirm')?.textContent === 'Manger Nom3' && (document.querySelector('#night-confirm') as HTMLButtonElement).disabled);
  const other = await mate.wait((m) => m.table?.panel?.stage === 'acting', before);
  assert.deepEqual(other.table.panel.pack, [{ name: 'Ana', choice: 'Nom5' }], 'les votes se voient en direct');
  await wolf.evaluate(() => (window as unknown as Probe).socket.close());
  await wolf.waitForSelector('body[data-view=night]', { state: 'attached' });
  assert.equal(await wolf.innerHTML('#v-act'), '');
  await wolf.getByText('C’est noté. Tu peux encore changer.').waitFor();
  await wolf.evaluate((vote) => (window as unknown as Probe).socket.send(JSON.stringify(vote)), { ...ballot, target: target('Nom1') });
  await wolf.waitForFunction(() => (window as unknown as Probe).errors.includes('BAD_TARGET'));
  await mate.ok({ t: 'night_input', turn: game.state.turn, kind: 'loups', target: target('Nom4') }, 'personal');

  await wolf.waitForFunction(() => document.querySelectorAll('#v-act [data-target]').length === 2);
  await wolf.reload();
  await wolf.waitForFunction(() => document.querySelectorAll('#v-act [data-target]').length === 2);
  await vote('Nom4');
  await mate.ok({ t: 'night_input', turn: game.state.turn, kind: 'loups', target: target('Nom4') }, 'personal');
  await wolf.locator('#night-calls .is-answered').getByText('La meute').waitFor();
  game.state.until = Date.now();
  await wolf.waitForSelector('body[data-view=night]', { state: 'attached' });
  assert.equal(await wolf.innerHTML('#v-act'), '', 'rien ne reste dans la page');
  assert.ok(villager.messages.every((m) => !m.table?.panel), 'un villageois ne reçoit aucun appel');
  game.state.until = Date.now();
  await villager.wait((m) => m.table?.phase === 'REPORT');
  await wolf.waitForSelector('body[data-view=card]', { state: 'attached' });
  for (const m of villager.messages.filter((m) => m.table?.phase === 'NIGHT')) {
    assert.deepEqual(Object.keys(m).sort(), ['t', 'table']);
    assert.deepEqual(Object.keys(m.table).sort(), ['calls', 'night', 'phase', 'turn']);
  }
  assert.equal(players.byName('Nom4')!.alive, false);
  assert.deepEqual(errors, []);
});
