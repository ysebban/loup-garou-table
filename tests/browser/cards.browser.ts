import assert from 'node:assert/strict';
import { type TestContext, describe, it } from 'node:test';
import { ROLE_CATALOG } from '../../src/game/game.catalog.ts';
import type { Role } from '../../src/game/game.model.ts';
import { browse } from '../support/browser.ts';
import { Client, V, setup } from '../support/client.ts';

interface State { role: Role; muted?: true; night?: 1; turned?: true; model?: true; morning?: true }
const ROLES = Object.keys(ROLE_CATALOG) as Role[];
const SIZES = [[390, 664], [375, 553], [320, 568]] as const;

/** Cartes que la partie a changées. Celles du Chien-loup et de l'Enfant sauvage se lisent après la première nuit. */
const CHANGED = [
  { role: 'marionnettiste', muted: true }, { role: 'chien-loup', night: 1 }, { role: 'chien-loup', night: 1, turned: true },
  { role: 'enfant-sauvage', night: 1, model: true }, { role: 'enfant-sauvage', night: 1 }, { role: 'enfant-sauvage', night: 1, turned: true },
  { role: 'voleur', night: 1 }, { role: 'ange', night: 1, morning: true },
] as const satisfies State[];
const STATES: readonly State[] = [...ROLES.map((role) => ({ role })), ...CHANGED];

// Deux moitiés en parallèle : chaque carte demande un appui réel, seule puis en couple.
describe('petits téléphones : chaque carte tient au-dessus du bouton, seule ou en couple ; « Les autres » ne dit rien de la sienne', { concurrency: 2 }, () => {
  for (const half of [0, 1]) it(`moitié ${half + 1}`, (t) => check(t, STATES.filter((_, i) => i % 2 === half)));
});

async function check(t: TestContext, states: readonly State[]) {
  const { app, port, open, shot, errors } = await browse(t, { pace: 1, tickMs: 20 });
  const tablet = await Client.open(port, 'tablet');
  const { code } = await tablet.ok({ t: 'create', ...V, config: { ...setup, roles: ['chasseur'] } }, 'display');
  for (const name of ['Maximilien-Alexandre', 'W'.repeat(20)]) await (await Client.open(port, 'player')).ok({ t: 'join', ...V, code, name }, 'joined');
  const pages = [];
  for (const [i, [width, height]] of SIZES.entries()) {
    const page = await open(`/?code=${code}`, undefined, { width, height });
    await page.fill('#i-name', `Nom${i}`);
    await page.click('#b-join');
    pages.push(page);
    await page.getByText('sur 5 joueurs').waitFor();
  }
  tablet.send({ t: 'advance', turn: 1, stage: null });
  await Promise.all(pages.map((page) => page.getByText('Ta carte secrète').waitFor()));

  const { game, players } = app.rooms.all()[0]!;
  game.tick = () => 'all'; // chaque rôle posé ci-dessous arrive aux téléphones avant la fin de l'appui
  game.enter('BOND', 'Chacun regarde sa carte', '', 35); // la carte y porte une ligne de plus sans lien
  const [partner, widePartner] = players.all();
  const mine = pages.map((_, i) => players.all().find((p) => p.name === `Nom${i}`)!);
  const sheets = new Set<string>();
  let state: State;
  game.isMuted = () => !!state.muted;
  game.isWolf = () => !!state.turned;
  game.modelOf = () => (state.model ? widePartner : undefined);
  for (state of states) {
    const { role } = state;
    const changed = Object.keys(state).length > 1;
    const bonding = !state.morning && (role !== 'enfant-sauvage' || !changed);
    game.state.night = state.night ?? 0;
    game.state.phase = bonding ? 'BOND' : 'DEBATE';
    game.startTimer(35); // la carte se ferme seule à la fin annoncée de la reconnaissance
    for (const inLove of [false, true]) {
      for (const player of mine) player.role = role;
      // Un pseudo sans coupure peut déborder de la face fixe sans élargir le document.
      game.partnerOf = (player) => inLove ? (player === mine[2] ? widePartner : partner) : undefined;
      await Promise.all(pages.map(async (page, i) => {
        await page.click('#card');
        await page.waitForSelector('#card-face h2');
        const { title, text, close, art, wide } = await page.evaluate(() => {
          const content = document.querySelector('.face__text')!;
          const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
          return {
            title: document.querySelector('#card-face h2')!.textContent, text: box('.face__text').bottom,
            close: box('#card-close').top, art: box('.face__art').height, wide: Math.max(document.documentElement.scrollWidth - innerWidth,
              content.scrollWidth - content.clientWidth),
          };
        });
        const [plain, bound] = await page.evaluate(() => ['.love--none', '.love:not(.love--none)'].map((selector) => {
          const line = document.querySelector(selector);
          return line && getComputedStyle(line).backgroundColor;
        }));
        if (bonding || inLove) assert.ok(inLove ? bound === 'rgb(91, 28, 19)' : plain && plain !== 'rgb(91, 28, 19)', 'le rouge est réservé aux amoureux');
        assert.equal(title, ROLE_CATALOG[mine[i]!.role!].name);
        const where = `${title}, ${inLove ? 'en couple' : 'seul'}, ${SIZES[i]!.join('×')}`;
        assert.ok(text <= close, `${where} : texte à ${text}, bouton à ${close}`);
        assert.ok(art >= 70 && wide <= 0, `${where} : illustration de ${art} px, débord de ${wide} px`);
        if (inLove && role === 'loup-garou') await page.waitForTimeout(process.env.SHOTS ? 500 : 0).then(() => shot(page, `carte-${i}`));
        if (role === 'enfant-sauvage' && state.model) {
          await page.locator('#card-face .moments').getByText('W'.repeat(20)).waitFor();
        }
        assert.equal(await page.locator('#card-face .camp--pack').count(), ['loup-garou'].includes(role) || state.turned ? 1 : 0, where);
        if (role === 'loup-blanc' && !(i % 2)) {
          await page.waitForTimeout(process.env.SHOTS ? 500 : 0).then(() => shot(page, `${Object.keys(state).join('-')}-${role}-${inLove}-${i}`));
        }
        await page.click('#card-close');
        if (i || inLove || changed) return;
        await page.click('#b-roster');
        sheets.add(await page.innerHTML('#roster-cards'));
        await page.click('#b-roster-close');
      }));
    }
  }
  assert.equal(sheets.size, 1);
  const [page] = pages as [typeof pages[0] & {}];
  await page.click('#b-roster');
  assert.deepEqual(await page.locator('#roster-cards b').allInnerTexts(), ['1', '1', '3'], 'un loup, un chasseur, trois villageois');
  await shot(page, 'les-autres');
  await page.click('[data-sheet=chasseur]');
  await page.getByText(ROLE_CATALOG.chasseur.more).waitFor();
  await shot(page, 'fiche');
  await page.click('#b-sheet-close');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-sheet')), 'chasseur');
  await page.click('#b-roster-close');
  assert.deepEqual(errors, []);
}
