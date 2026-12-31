import { ANGEL_IN_LOVE, type RoleText, goalInLove } from '../../src/game/game.catalog.ts';
import type { Role } from '../../src/game/game.model.ts';
import { roleCard, roleLines } from '../game/roles.ts';
import { $ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';

const HOLD_MS = 300;

/** Tout ce que la carte peut dire à cette personne, et à elle seule. */
export interface OwnCard {
  readonly role: Role;
  readonly partner: string | null;
  readonly model: string | null;
  readonly turned: boolean;
  readonly muted: boolean;
  readonly night: number;
  /** Pendant la reconnaissance, une carte sans lien le dit aussi : tout le monde lit quelque chose. */
  readonly bonding: boolean;
}

/**
 * Carte lisible seulement tant que le doigt reste posé sur le sceau. Elle s'ouvre au-dessus, le pouce ne la cache pas.
 * Ni son texte ni son image ne sont dans la page le reste du temps.
 */
export class CardView {
  readonly #card = $('#card');
  readonly #face = $('#card-face');
  readonly #onSeen: () => void;
  #own: OwnCard | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #holding = false;

  constructor(onSeen: () => void) {
    this.#onSeen = onSeen;
    const card = this.#card;
    const hide = () => this.hide();
    card.addEventListener('pointerdown', (event) => {
      if (event.button) return;
      try { card.setPointerCapture(event.pointerId); } catch { /* pointeur déjà relâché */ }
      this.#hold();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) card.addEventListener(type, hide);
    card.addEventListener('contextmenu', (event) => event.preventDefault());
    const pressed = ({ key }: KeyboardEvent) => key === ' ' || key === 'Enter';
    card.addEventListener('keydown', (event) => {
      if (!pressed(event)) return;
      event.preventDefault();
      if (!event.repeat) this.#hold();
    });
    card.addEventListener('keyup', (event) => { if (pressed(event)) hide(); });
    for (const type of ['blur', 'pagehide']) window.addEventListener(type, hide);
    document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  }

  set(own: OwnCard | null): void { this.#own = own; }

  hide(): void {
    clearTimeout(this.#timer);
    this.#holding = false;
    this.#card.classList.remove('is-holding');
    document.body.classList.remove('is-revealed');
    this.#face.hidden = true;
    this.#face.replaceChildren();
    $('#card-hint').textContent = 'Maintiens pour lire';
  }

  #hold(): void {
    if (this.#holding || !this.#own) return;
    this.#holding = true;
    this.#card.style.setProperty('--hold', `${HOLD_MS}ms`);
    this.#card.classList.add('is-holding');
    this.#timer = setTimeout(() => {
      if (!this.#own) return;
      this.#open(this.#own);
      this.#onSeen();
    }, HOLD_MS);
  }

  #open(own: OwnCard): void {
    const { role, partner, model, turned, night, bonding } = own;
    const { name, camp, goal, lines, image } = roleCard(role, own);
    const pack = role === 'loup-garou' || turned;
    // Son appel suit la reconnaissance : avant, l'absence de modèle ne veut rien dire.
    const chosen = role === 'enfant-sauvage' && !turned && night > 0 && !bonding;
    const moments: RoleText['lines'] = chosen ? [['Ton modèle', model ?? 'Personne. Tu restes avec le village.'], ...lines.slice(1)] : lines;
    draw(this.#face, html`<div class="face__art"><img src="${image}" alt=""></div>
      <div class="face__text"><h2>${name}</h2><p class="camp ${pack && 'camp--pack'}">${camp}</p>
      ${partner ? html`<p class="love">Tu aimes <b>${partner}</b>. Si l’un de vous meurt, l’autre meurt aussi. ${role === 'ange' && bonding && ANGEL_IN_LOVE}${goalInLove(pack, partner, role === 'loup-blanc')}</p>`
        : html`${bonding && html`<p class="love love--none">Cupidon n’a pas pensé à toi.</p>`}<p class="goal">${goal}</p>`}
      ${roleLines(moments)}</div>`);
    this.#face.hidden = false;
    document.body.classList.add('is-revealed');
    $('#card-hint').textContent = 'Relâche pour cacher';
  }
}
