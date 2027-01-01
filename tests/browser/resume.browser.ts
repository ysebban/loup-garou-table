import assert from 'node:assert/strict';
import { it } from 'node:test';
import { adjust, browse } from '../support/browser.ts';
import { serve } from '../support/client.ts';

it('liens et clés invalides : la tablette revient aux réglages, le téléphone à l’inscription', async (t) => {
  const { open, phone, errors } = await browse(t);
  const stranger = await open('/mj?table=ABCD');
  await stranger.getByText('Réouverture réservée à la tablette d’origine.').waitFor();
  await stranger.waitForSelector('#create');
  assert.equal(new URL(stranger.url()).search, '');

  const broken = await open('/mj?table=TROPLONGPOURUNCODE', () => sessionStorage.setItem('lg.key.TROPLONGPOURUNCODE', 'x'));
  await broken.getByText('Lien de table invalide.').waitFor();
  await broken.waitForSelector('#create');

  const old = await phone('/?code=ABCD');
  await old.evaluate(() => localStorage.setItem('lg.live.ABCD', JSON.stringify({ token: 'x'.repeat(65), name: 'Ana' })));
  await old.reload();
  await old.waitForSelector('#j-code-row');
  await old.fill('#i-name', 'Ana');
  await old.click('#b-join');
  await old.getByText(/Partie introuvable/).waitFor();
  assert.equal(await old.evaluate(() => localStorage.getItem('lg.live.ABCD')), null);
  assert.deepEqual(errors, []);
});

it('/join demande le code, et rend sa place dans un autre navigateur quand la tablette accepte', async (t) => {
  const { open, phone, shot, app, errors } = await browse(t, { pace: 1 });
  const table = await open('/');
  await table.waitForSelector('#status.online');
  assert.equal(await table.getAttribute('#have-code', 'href'), './join');
  await table.selectOption('#tie', 'none');
  await table.click('#create');
  const code = (await table.textContent('.invite strong'))!;
  const first = await phone('/join');
  await first.fill('#i-code', code.toLowerCase());
  await first.fill('#i-name', 'Ana');
  await first.click('#b-join');
  await first.getByText('En attente des autres téléphones.').waitFor();
  assert.equal(new URL(first.url()).search, `?code=${code}`);
  await table.locator('.places .is-lit').waitFor();
  // Fermer la page quitte la table ; la place reste à son nom.
  await first.goto('about:blank');
  await table.getByText('Ana · absent').waitFor();

  const other = await phone(`/join?code=${code}`);
  assert.ok(!await other.isVisible('#i-code'), 'le QR remplit le code');
  await other.fill('#i-name', 'ana');
  await other.click('#b-join');
  const [number] = (await other.getByText(/demande n° \d+/).innerText()).match(/n° \d+/)!;
  await table.getByText(`revient sur un autre téléphone, demande ${number}.`).waitFor();
  await shot(table, 'demande-de-place');
  await table.getByRole('button', { name: 'Refuser' }).click();
  await other.getByText('La tablette a refusé.').waitFor();
  await other.click('#b-join');
  await other.getByText('En attente…').waitFor();
  await table.getByRole('button', { name: 'Accepter' }).click();
  await other.getByText('En attente des autres téléphones.').waitFor();
  await table.waitForSelector('#claims', { state: 'hidden' });
  assert.equal(app.rooms.all()[0]!.players.size, 1);
  assert.deepEqual(errors, []);
});

it('place reprise ailleurs, puis redémarrage du serveur : chaque écran dit quoi faire', async (t) => {
  const { open, phone, stop, port, errors } = await browse(t, { pace: 1 });
  const table = await open('/');
  await table.waitForSelector('#status.online');
  await table.selectOption('#tie', 'none');
  await adjust(table, 'expected', -3);
  await adjust(table, 'wolves', -1);
  await table.click('[data-role=chasseur]');
  await table.click('#create');
  const code = await table.textContent('.invite strong');
  const player = await phone(`/?code=${code}`);
  await player.fill('#i-name', 'Ana');
  await player.click('#b-join');
  await player.getByText('sur 5 joueurs').waitFor();

  const second = await player.context().newPage();
  await second.goto(player.url());
  await second.getByText('sur 5 joueurs').waitFor();
  await player.getByText('Partie ouverte ailleurs').waitFor();
  // Sans réseau, « Reprendre ici » annonce la connexion en cours plutôt que l'ancien message.
  await player.evaluate(() => {
    const native = WebSocket;
    window.WebSocket = class extends native { constructor() { super('ws://127.0.0.1:9'); window.WebSocket = native; } };
  });
  await player.click('#b-action');
  await player.getByText('Connexion à la partie…').waitFor();
  await player.getByText('sur 5 joueurs').waitFor();
  await second.getByText('Partie ouverte ailleurs').waitFor();

  const twin = await table.context().newPage();
  const session = await table.evaluate(() => ({ ...sessionStorage }));
  await twin.addInitScript((entries) => { for (const [k, v] of Object.entries(entries)) sessionStorage.setItem(k, v as string); }, session);
  await twin.goto(table.url());
  await twin.waitForSelector('.invite');
  await table.getByText('Tablette reprise dans un autre onglet.').waitFor();

  await stop();
  await twin.getByText('Reconnexion…').waitFor();
  await player.waitForSelector('#net');
  await serve(t, { port });
  await twin.getByText(/le serveur a redémarré/).waitFor();
  await twin.waitForSelector('#create');
  await player.getByText(/le serveur a redémarré/).waitFor();
  assert.ok(await player.isVisible('#i-code'));
  assert.deepEqual(errors, []);
});
