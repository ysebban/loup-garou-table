import { ANGEL_IN_LOVE, type RoleText, goalInLove } from '../../src/game/game.catalog.ts';
import type { Role } from '../../src/game/game.model.ts';
import { roleCard, roleLines } from '../game/roles.ts';
import { $ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';

/** Un double appui ouvrirait la carte puis la cacherait aussitôt : le second bouton attend un instant. */
const DOUBLE_TAP_MS = 400;

/** Tout ce que la carte peut dire à cette personne, et à elle seule. */
export interface OwnCard {
  readonly role: Role;
  readonly partner: string | null;
  readonly model: string | null;
  readonly turned: boolean;
  readonly muted: boolean;
  /** Où en est son pouvoir, et ce que cette personne a appris. */
  readonly notes: readonly string[];
  readonly night: number;
  /** Pendant la reconnaissance, une carte sans lien le dit aussi : tout le monde lit quelque chose. */
  readonly bonding: boolean;
  /** Son premier but tient encore : l'Ange peut gagner en mourant. */
  readonly pending: boolean;
}

/**
 * « Moi » : un appui sur le sceau ouvre la carte et dit où en est son pouvoir, « Cacher » la referme. Elle se referme aussi dès que la page n'est plus devant.
 * Fermée, ni son texte ni son image ne sont dans la page.
 */
export class CardView {
  readonly #card = $<HTMLButtonElement>('#card');
  readonly #close = $<HTMLButtonElement>('#card-close');
  readonly #face = $('#card-face');
  #own: OwnCard | null = null;

  /** `onRead` : la personne a lu sa carte, puis touché « Cacher ». */
  constructor(onRead: () => void) {
    this.#card.onclick = () => { if (this.#own) this.#open(this.#own); };
    this.#close.onclick = () => {
      this.hide();
      this.#offer(this.#card);
      onRead();
    };
    const hide = () => this.hide();
    for (const type of ['blur', 'pagehide']) window.addEventListener(type, hide);
    document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  }

  set(own: OwnCard | null): void { this.#own = own; }

  hide(): void {
    document.body.classList.remove('is-revealed');
    this.#face.hidden = this.#close.hidden = true;
    this.#face.replaceChildren();
  }

  /** Le bouton suivant apparaît sous le même doigt. */
  #offer(button: HTMLButtonElement): void {
    button.disabled = true;
    setTimeout(() => {
      button.disabled = false;
      if (document.activeElement === document.body) button.focus({ preventScroll: true });
    }, DOUBLE_TAP_MS);
  }

  #open(own: OwnCard): void {
    const { role, partner, model, turned, notes, bonding } = own;
    const { name, camp, goal, lines, image } = roleCard(role, own);
    const pack = role === 'loup-garou' || turned;
    const moments: RoleText['lines'] = model && !turned ? [['Ton modèle', model], ...lines.slice(1)] : lines;
    draw(this.#face, html`<div class="face__art"><img src="${image}" alt=""></div>
      <div class="face__text"><h2>${name}</h2><p class="camp ${pack && 'camp--pack'}">${camp}</p>
      ${notes.length > 0 && html`<ul class="notes">${notes.map((note) => html`<li>${note}</li>`)}</ul>`}
      ${partner ? html`<p class="love">Tu aimes <b>${partner}</b>. Si l’un de vous meurt, l’autre meurt aussi. ${role === 'ange' && bonding && own.pending && ANGEL_IN_LOVE}${goalInLove(pack, partner, role === 'loup-blanc')}</p>`
        : html`${bonding && html`<p class="love love--none">Cupidon n’a pas pensé à toi.</p>`}<p class="goal">${goal}</p>`}
      ${roleLines(moments)}</div>`);
    this.#face.hidden = this.#close.hidden = false;
    document.body.classList.add('is-revealed');
    this.#face.scrollTop = 0;
    this.#offer(this.#close);
  }
}
