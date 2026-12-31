import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { Page } from 'playwright-core';
import { adjust, browse } from '../support/browser.ts';

it('le MJ mène une nuit puis les téléphones élisent un maire et lui laissent le verdict', async (t) => {
  const { open, phone, errors } = await browse(t, { pace: 1 });
  const mj = await open('/');
  await mj.waitForSelector('#status.online');
  await adjust(mj, 'expected', -3);
  await adjust(mj, 'wolves', -1);
  for (const role of ['voyante', 'sorciere', 'chasseur']) await mj.click(`[data-role=${role}]`);
  await mj.click('[data-mj=human]');
  await mj.click('#mayor');
  await mj.selectOption('#tie', 'none');
  await mj.click('#create');
  const code = await mj.textContent('.invite strong');
  const players: Page[] = [];
  for (let i = 0; i < 5; i++) {
    const p = await phone('/?code=' + code);
    players.push(p);
    await p.fill('#i-name', 'Nom' + i);
    await p.click('#b-join');
    await mj.getByText('Nom' + i, { exact: true }).waitFor();
  }
  for (const p of players) {
    await p.locator('#card').hover();
    await p.mouse.down();
    await p.waitForSelector('#card-face h2');
    await p.mouse.up();
    await p.click('#b-action');
  }
  const next = async (label: string) => {
    await mj.getByText(label, { exact: true }).first().waitFor();
    await mj.click('#advance');
  };
  await next('Le village s’endort');
  await next('Appel terminé');
  mj.once('dialog', (dialog) => dialog.accept());
  await next('Passer sans action');
  await next('Avant l’aube');
  // Second appui dès l'affichage de l'annonce : elle doit rester à l'écran.
  await mj.waitForFunction(() => {
    if (document.querySelector('h1')?.textContent !== 'Aube') return false;
    document.querySelector<HTMLButtonElement>('#advance')!.click();
    return true;
  });
  await mj.waitForTimeout(300);
  assert.equal(await mj.textContent('h1'), 'Aube');
  assert.equal(await mj.textContent('#advance'), 'Passer au vote du maire');
  await next('Aube');

  const vote = async (i: number, target: number, question: string) => {
    const p = players[i]!;
    await p.click('#b-action');
    await p.getByText(question, { exact: true }).waitFor();
    await p.locator('.ballot').filter({ hasText: 'Nom' + target }).click();
    await p.click('#vote-confirm');
  };
  for (const [i, target] of [1, 2, 1, 1, 1].entries()) await vote(i, target, 'Qui élire à la mairie ?');
  assert.equal(await mj.textContent('#advance'), 'Passer au vote éliminatoire');
  await next('Le débat du village');
  for (const [i, target] of [2, 3, 3, 2, 0].entries()) await vote(i, target, 'Qui éliminer ?');
  await mj.getByText('Le maire tranche').waitFor();
  await vote(1, 2, 'À toi de trancher');
  await players[2]!.getByText('Tu es hors jeu').waitFor();
  assert.deepEqual(errors, []);
});
