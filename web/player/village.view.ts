import type { PublicTable } from '../../src/game/game.messages.ts';
import type { Role } from '../../src/game/game.model.ts';
import { cardsLeft } from '../game/deck.ts';
import { roleCard } from '../game/roles.ts';
import { SheetView } from '../game/sheet.view.ts';
import { chronicle } from '../game/story.ts';
import { $ } from '../shared/dom.ts';
import { html, refresh } from '../shared/html.ts';

/** « Les autres » : qui est en vie, quelles cartes restent en jeu, qui est mort et avec quelle carte. « L'histoire » : la chronique. */
export class VillageView {
  readonly #others = $<HTMLDialogElement>('#roster');
  readonly #story = $<HTMLDialogElement>('#story');
  readonly #sheet = new SheetView();

  constructor() {
    for (const [dialog, button] of [[this.#others, '#b-roster'], [this.#story, '#b-story']] as const) {
      $(button).onclick = () => dialog.showModal();
      $(`${button}-close`).onclick = () => dialog.close();
      dialog.onclick = (event) => { if (event.target === dialog) dialog.close(); };
    }
    this.#others.addEventListener('click', ({ target }) => {
      const sheet = (target as Element).closest<HTMLElement>('[data-sheet]')?.dataset.sheet;
      if (sheet) this.#sheet.open(sheet as Role | 'amoureux');
    });
  }

  open(): void { this.#others.showModal(); }

  close(): void {
    for (const view of [this.#others, this.#story, this.#sheet]) view.close();
  }

  draw(table: PublicTable, me: string): void {
    const { phase, players, expected, mayor, history, revealed, roles } = table;
    const lobby = phase === 'LOBBY';
    const alive = players.filter((p) => p.alive);
    $('#slot-count').textContent = String(players.length);
    $('#slot-total').textContent = `sur ${expected} joueurs`;
    $('#b-roster').textContent = $('#roster-title').textContent = lobby ? 'Le village' : 'Les autres';
    $('#roster-alive').textContent = lobby ? `${players.length} sur ${expected}` : `${alive.length} en vie`;
    refresh($('#roster-list'), html`${alive.map(({ id, name, online, muted, voteless }) => {
      const notes = [id === me && 'toi', id === mayor && 'maire', muted && 'ne parle plus', voteless && 'ne vote plus', !online && 'absent'].filter(Boolean).join(', ');
      return html`<li><span>${name}</span><span>${notes}</span></li>`;
    })}`);

    const card = (id: Role | 'amoureux', count: number | null, name: string, image: string) =>
      html`<li><button class="role" data-sheet="${id}"><img src="${image}" alt=""><strong>${name}</strong>${count !== null && html`<b>${count}</b>`}</button></li>`;
    $('#roster-left').textContent = lobby ? 'Les cartes de la partie' : 'Cartes encore en jeu';
    refresh($('#roster-cards'), html`${cardsLeft(table).map(([role, count]) => card(role, count, roleCard(role).name, roleCard(role).image))}
      ${roles.includes('cupidon') && card('amoureux', null, 'Les amoureux', roleCard('cupidon').image)}`);
    $('#roster-aside').hidden = !roles.includes('voleur');

    $('#roster-gone').hidden = !revealed.length;
    refresh($('#roster-dead'), html`${revealed.map(({ id, role }) =>
      html`<li><span>${players.find((p) => p.id === id)?.name}${id === me && ' (toi)'}</span><button data-sheet="${role}">${roleCard(role).name}</button></li>`)}`);

    $('#b-story').hidden = !history.length;
    refresh($('#story-list'), chronicle(table));
  }
}
