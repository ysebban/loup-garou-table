import { LOVERS, ROLE_CATALOG } from '../../src/game/game.catalog.ts';
import type { Role } from '../../src/game/game.model.ts';
import { $, $$ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';
import { ROLE_IDS, roleCard, roleLines } from './roles.ts';

const lovers = { ...LOVERS, camp: 'Liés par Cupidon', image: roleCard('cupidon').image };
const sheets: Record<string, typeof lovers> = {
  ...Object.fromEntries(ROLE_IDS.map((id) => [id, roleCard(id)])), amoureux: lovers,
};

/** Livret des rôles. Identique sur tous les téléphones : le consulter ne dit rien de sa propre carte. */
export class BookletView {
  readonly #dialog = $<HTMLDialogElement>('#booklet');
  readonly #body = $('#booklet-body');

  constructor() {
    const dialog = this.#dialog;
    $('#b-booklet').onclick = () => { this.#list(); dialog.showModal(); };
    $('#b-booklet-close').onclick = () => dialog.close();
    dialog.onclick = (event) => { if (event.target === dialog) dialog.close(); };
  }

  close(): void { this.#dialog.close(); }

  #list(focus?: string): void {
    const row = (id: string) => html`<li><button class="role" data-sheet="${id}"><img src="${sheets[id]!.image}" alt=""><span><strong>${sheets[id]!.name}</strong>${sheets[id]!.goal}</span></button></li>`;
    const group = (title: string) => html`<h3>${title}</h3><ul>${ROLE_IDS.filter((id) => (ROLE_CATALOG[id].group ?? ROLE_CATALOG[id].camp) === title).map(row)}</ul>`;
    draw(this.#body, html`${group('La meute')}${group('Le village')}${group('Changent de camp')}${group('Jouent pour eux')}<h3>En couple</h3><ul>${row('amoureux')}</ul>`);
    for (const button of $$('[data-sheet]', this.#body)) button.onclick = () => this.#sheet(button.dataset.sheet!);
    if (focus) $(`[data-sheet="${focus}"]`, this.#body).focus();
    else this.#body.scrollTop = 0;
  }

  #sheet(id: string): void {
    const { name, camp, goal, lines, more, image } = sheets[id as Role]!;
    draw(this.#body, html`<div class="sheet"><img src="${image}" alt=""><h3>${name}</h3><p class="camp">${camp}</p>
      <p class="goal">${goal}</p>${roleLines(lines)}<p>${more}</p><button id="b-sheets" class="btn">Tous les rôles</button></div>`);
    this.#body.scrollTop = 0;
    const back = $('#b-sheets', this.#body);
    back.onclick = () => this.#list(id);
    back.focus({ preventScroll: true });
  }
}
