import type { TabletTable } from '../../src/game/game.messages.ts';
import type { NextStep } from '../../src/game/game.model.ts';
import { html } from '../shared/html.ts';
import { roleCard } from './roles.ts';
import { chronicle, recapOf } from './story.ts';

export type DayTable = Exclude<TabletTable, { phase: 'NIGHT' }>;

const NEXT: Record<NextStep, string> = {
  deal: 'Distribuer les cartes',
  election: 'Passer au vote du maire', debate: 'Ouvrir le débat', verdict: 'Passer au vote éliminatoire', runoff: 'Passer au second tour',
  close: 'Clore le scrutin', night: 'Passer à la nuit', continue: 'Continuer',
};

function progress(table: DayTable, expected: number) {
  if (table.phase === 'VOTE' && table.ballot === 'decision') return html`<p>En attente du maire</p>`;
  const [done, label] = table.phase === 'CARDS' ? [table.ready, 'cartes confirmées']
    : table.phase === 'DEBATE' ? [table.ready, 'prêts à voter']
    : table.phase === 'VOTE' ? [table.received, 'bulletins reçus'] : [null, ''];
  // Des bulletins ou des cartes, jamais l'ordre des places : l'écran ne dit pas qui a répondu.
  const slips = Array.from({ length: expected }, (_, i) => html`<i class="${i < Number(done) && 'is-in'}"></i>`);
  return done !== null && html`<div class="slips slips--${table.phase === 'CARDS' ? 'cards' : 'vote'} ${expected > 9 && 'slips--many'}" aria-hidden="true">${slips}</div><p>${done} / ${expected} ${label}</p>`;
}

/** Pause dans la nuit : l'écran reste sombre et ne dit rien de plus que la consigne. */
const bond = ({ title, text, human, paused }: DayTable) => html`<section class="night-panel">
  <header><div><h1>${title}</h1><p>${text}</p></div><strong id="remaining"></strong></header>
  <p>${paused ? 'Pause · reconnectez la tablette.' : 'Chacun touche le sceau de son téléphone et regarde sa carte.'}</p>
  ${human && html`<button id="advance" class="link">Tout le monde a regardé</button>`}</section>`;

/** Écran commun du jour : l'illustration respire en haut, l'annonce et le registre sont posés dans l'encre du bas. */
export function day(table: DayTable) {
  const { players, phase, night, history, revealed, mayor } = table;
  if (phase === 'BOND') return bond(table);
  const recap = recapOf(table);
  const alive = players.filter((p) => p.alive).length;
  const tag = phase === 'ENDED' ? 'Fin de partie' : night ? `Jour ${night}` : phase === 'CARDS' ? 'La distribution' : 'Avant la première nuit';
  const size = revealed.length > 8 ? 'revealed--many' : revealed.length > 3 || phase !== 'REPORT' ? 'revealed--some' : '';
  const villager = ({ id, name, alive, online, muted, voteless }: DayTable['players'][number]) => {
    const notes = [id === mayor && 'maire', muted && 'ne parle plus', voteless && 'ne vote plus', !alive ? 'hors jeu' : !online && 'absent'].filter(Boolean).join(', ');
    return html`<li class="${!alive && 'out'} ${id === mayor && 'mayor'}"><b>${name}</b><span>${notes}</span></li>`;
  };
  return html`<section class="collective collective--${phase.toLowerCase()}"><article>
      <div class="row"><span>${tag} · ${table.code}</span></div>
      <h1>${table.title}</h1><p class="story">${table.text}</p>
      ${table.paused && html`<p class="pause">Pause · reconnectez les appareils absents avec le même navigateur.</p>`}
      ${progress(table, ['VOTE', 'DEBATE'].includes(phase) ? players.filter((p) => p.alive && !p.voteless).length : alive)}
      ${revealed.length > 0 && html`<div class="revealed ${size}">${revealed.map(({ id, role }) => {
        const { name, image } = roleCard(role);
        return html`<figure><img src="${image}" alt=""><figcaption>${players.find((p) => p.id === id)?.name} <span>${name}</span></figcaption></figure>`;
      })}</div>`}
      ${recap && html`<ul class="recap">${recap.details.map((line) => html`<li>${line}</li>`)}</ul>`}
      <div class="actions">
      ${table.next && !table.paused && html`<button class="seal-plate" id="advance">${NEXT[table.next]}</button>`}
      ${phase === 'ENDED' && html`<button class="seal-plate" id="again">Nouvelle table</button>`}
      ${!table.human && html`<button class="link" id="repeat">Réécouter</button>`}</div></article>
      <aside><div class="row"><h2>Le village</h2><span>${alive} en vie</span></div>
      <ul class="villagers ${players.length > 12 && 'villagers--many'}">${players.map(villager)}</ul>
      ${history.length > 0 && html`<div class="chronicle"><h2>L’histoire</h2><ol>${chronicle(table, recap)}</ol></div>`}</aside></section>`;
}
