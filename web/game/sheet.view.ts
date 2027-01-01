import { LOVERS } from '../../src/game/game.catalog.ts';
import type { Role } from '../../src/game/game.model.ts';
import { $ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';
import { roleCard, roleLines } from './roles.ts';

/** Explication publique d'une carte. La même sur tous les téléphones : la lire ne dit rien de la sienne. */
export class SheetView {
  readonly #dialog = $<HTMLDialogElement>('#sheet');

  constructor() {
    $('#b-sheet-close').onclick = () => this.close();
  }

  close(): void { this.#dialog.close(); }

  open(id: Role | 'amoureux'): void {
    const { name, camp, goal, lines, more, image } = id === 'amoureux'
      ? { ...LOVERS, camp: 'Liés par Cupidon', image: roleCard('cupidon').image } : roleCard(id);
    draw($('#sheet-body'), html`<div class="sheet"><img src="${image}" alt=""><h3>${name}</h3><p class="camp">${camp}</p>
      <p class="goal">${goal}</p>${roleLines(lines)}<p>${more}</p></div>`);
    this.#dialog.showModal();
    this.#dialog.scrollTop = 0;
  }
}
