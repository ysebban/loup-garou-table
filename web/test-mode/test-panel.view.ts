import type { Drive, TestTable } from '../../src/test-mode/test-mode.messages.ts';
import { roleCard } from '../game/roles.ts';
import { $, $$ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';
import { ROOT } from '../shared/root.ts';

/** Commandes des robots au-dessus de la tablette, et leurs vrais écrans de téléphone en dessous. */
export class TestPanel {
  readonly #bar = document.createElement('aside');
  readonly #phones = document.createElement('section');
  /** Un cadre par robot dont on a pris les commandes. Il reste en place d'un message à l'autre : il garde sa connexion. */
  readonly #frames = new Map<string, HTMLElement>();

  constructor() {
    this.#bar.id = 'test-bar';
    this.#phones.id = 'test-phones';
    this.#bar.hidden = true;
    $('#stage').before(this.#bar);
    $('#stage').after(this.#phones);
  }

  clear(): void {
    this.#bar.hidden = true;
    this.#frames.clear();
    this.#phones.replaceChildren();
  }

  draw({ table, stage, robots }: TestTable, send: (command: Drive) => boolean): void {
    const { code, turn, phase, seconds, players, expected } = table;
    const free = expected - players.length;
    const unfolded = this.#bar.querySelector('details')?.open ?? false;
    draw(this.#bar, html`<div class="row"><strong>Mode test</strong>
      ${phase === 'LOBBY' && free > 0 && html`<button class="quiet" data-drive="fill">Remplir avec ${free} robot${free > 1 && 's'}</button>`}
      ${seconds !== null && html`<button class="quiet" data-drive="expire">Fin du délai</button>`}</div>
      ${phase === 'LOBBY' && html`<p>Rejoignez d’abord avec vos vrais téléphones, puis remplissez les places libres et distribuez les cartes.</p>`}
      ${robots.length > 0 && html`<details ${unfolded ? 'open' : ''}><summary>Robots · ouvrir un téléphone pour jouer à sa place</summary><ul>${robots.map(({ id, role, token }) => {
        const seat = players.find((p) => p.id === id);
        return html`<li><button class="quiet" data-robot="${id}" aria-pressed="${String(token !== null)}">${seat?.name}</button>
          <span>${role && roleCard(role).name}${!seat?.alive && ' · hors jeu'}</span></li>`;
      })}</ul></details>`}`);
    this.#bar.hidden = false;
    for (const button of $$('[data-drive]', this.#bar)) {
      button.onclick = () => send({ t: 'drive', turn, stage, kind: button.dataset.drive as 'fill' | 'expire' });
    }
    for (const button of $$('[data-robot]', this.#bar)) {
      const { id, token } = robots.find((robot) => robot.id === button.dataset.robot)!;
      button.onclick = () => send({ t: 'drive', kind: token ? 'give' : 'take', id });
    }
    for (const id of this.#frames.keys()) {
      if (!robots.some((robot) => robot.id === id && robot.token)) this.#close(id);
    }
    for (const { id, token } of robots) {
      if (token && !this.#frames.has(id)) this.#open(id, `${ROOT}join?code=${code}#robot=${token}`, players.find((p) => p.id === id)!.name);
    }
  }

  #close(id: string): void {
    this.#frames.get(id)?.remove();
    this.#frames.delete(id);
  }

  #open(id: string, address: string, name: string): void {
    const box = document.createElement('figure');
    const label = document.createElement('figcaption');
    const phone = document.createElement('iframe');
    label.textContent = phone.title = name;
    phone.src = address;
    box.append(label, phone);
    this.#frames.set(id, box);
    this.#phones.append(box);
  }
}
