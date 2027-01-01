import type { fromTablet } from '../../src/channels.ts';
import { LIMITS } from '../../src/game/game.model.ts';
import type { Census, Display } from '../../src/room/room.messages.ts';
import type { Static } from '../../src/shared/schema.ts';
import type { DayTable } from '../game/day.view.ts';
import { deckOf } from '../game/deck.ts';
import { roleCard } from '../game/roles.ts';
import { $, $$, toast } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';
import { problemOf, removable, tooManyWolves, without } from './census.ts';

type Command = Static<typeof fromTablet.Compose> | Static<typeof fromTablet.Remove>;
const many = (count: number) => (count > 1 ? 's' : '');

/** Cartes du paquet, telles que la table les a choisies. */
function deck(census: Census): string {
  return deckOf(census).map(([role, count]) => (role === 'loup-garou' ? `${count} ${count > 1 ? 'Loups-garous' : 'Loup-garou'}`
    : role === 'villageois' ? `${count} Villageois` : roleCard(role).name)).join(' · ');
}

/**
 * Salon : le QR sur le panneau du village, le registre des habitants dans la rue. Les fenêtres du décor s'allument à chaque arrivée.
 * Les places se changent sans toucher au code ni au QR.
 */
export class LobbyView {
  readonly #root: Element;
  readonly #send: (command: Command) => boolean;
  readonly #dialog = $<HTMLDialogElement>('#ask');
  #table: DayTable | null = null;
  /** Effectif demandé, en attendant que le serveur le confirme ou le refuse : deux appuis rapides comptent deux fois. */
  #asked: Census | null = null;
  /** Place dont on demande le retrait. */
  #leaving: string | null = null;

  constructor(root: Element, send: (command: Command) => boolean) {
    this.#root = root;
    this.#send = send;
  }

  draw(table: DayTable, { code, joinUrl, qr }: Pick<Display, 'code' | 'joinUrl' | 'qr'>): void {
    this.#table = table;
    if (this.#asked?.expected === table.expected) this.#asked = null;
    const { title, players, expected, wolves, roles, human, electMayor, tie, sleepwalking, next } = table;
    const missing = expected - players.length;
    const free = Array.from({ length: missing }, () => html`<li><span class="sr-only">Place libre</span></li>`);
    draw(this.#root, html`<section class="lobby">
  <div class="invite"><b>On cherche des habitants</b><img src="${qr}" alt="QR code de la table"><strong>${code}</strong></div>
  <div class="arrivals"><h1>${title}</h1>
    <p>Scannez l’affiche, ou ouvrez <a href="${joinUrl}" target="_blank" rel="noopener">${joinUrl.replace(/^https?:\/\//, '')}</a>. ${missing ? `Encore ${missing} place${many(missing)}.` : 'Toutes les places sont prises.'}</p>
    <ul class="places ${expected > 12 && 'places--many'}">${players.map(({ id, name, online }) =>
      html`<li class="${online && 'is-lit'}"><b>${name}</b>${!online && ' · absent'}<button class="evict" data-evict="${id}" aria-label="Retirer ${name}">×</button></li>`)}${free}</ul>
    <div class="muster">
      <div class="tally"><button data-seats="-1" aria-label="Une place de moins" ${expected <= LIMITS.minPlayers && 'disabled'}>−</button>
        <output>${expected} joueurs</output><button data-seats="1" aria-label="Une place de plus" ${expected >= LIMITS.maxPlayers && 'disabled'}>+</button></div>
      ${next === 'deal' && html`<button class="seal-plate" id="advance">Distribuer les cartes</button>`}</div>
    <p class="deck">${deck({ expected, wolves, roles })}</p>
    <p class="settings">${human && 'Le MJ garde la tablette. '}La carte des morts est montrée à tous.
      ${sleepwalking && 'Le matin, le rôle vu par la Voyante est annoncé.'}
      ${electMayor && 'Le maire tranche les égalités.'} ${electMayor ? 'Sans maire' : 'En cas d’égalité'}, ${tie === 'runoff' ? 'un second tour a lieu, puis personne n’est éliminé.' : 'personne n’est éliminé.'}</p>
    ${!human && html`<button id="test-voice" class="link">Tester la voix</button>`}</div></section>`);
    for (const button of $$('[data-seats]', this.#root)) button.onclick = () => this.#resize(Number(button.dataset.seats));
    for (const button of $$('[data-evict]', this.#root)) button.onclick = () => this.#evict(button.dataset.evict!);
    if (this.#leaving && !players.some(({ id }) => id === this.#leaving)) this.#shut();
  }

  /** La table quitte le salon. */
  close(): void {
    this.#asked = null;
    this.#shut();
  }

  #shut(): void {
    this.#leaving = null;
    if (this.#dialog.open) this.#dialog.close();
  }

  /** Demande refusée : la table garde ses places. */
  refused(): void { this.#asked = null; }

  #resize(by: number): void {
    const { expected, wolves, roles } = this.#asked ?? this.#table!;
    const { players } = this.#table!;
    if (expected + by < LIMITS.minPlayers || expected + by > LIMITS.maxPlayers) return;
    if (expected + by < players.length) return toast('Toutes les places sont prises. Retirez d’abord quelqu’un avec la croix.');
    this.#settle({ expected: expected + by, wolves, roles });
  }

  /** Envoie les effectifs, ou demande quelle carte retirer tant qu'il y en a trop. */
  #settle(census: Census): void {
    if (!problemOf(census)) {
      this.#shut();
      if (this.#send({ t: 'compose', ...census })) this.#asked = census;
      return;
    }
    this.#ask(html`<h2>Trop de ${tooManyWolves(census) ? 'loups' : 'cartes'} pour ${census.expected} joueurs</h2>
      <p>Quelle carte retirer ?</p>
      <div class="cut">${removable(census).map((card) => {
        const { name, image } = roleCard(card);
        return html`<button data-cut="${card}"><img src="${image}" alt=""><span>${name}</span></button>`;
      })}</div>
      <button class="quiet" data-keep>Garder ${census.expected + 1} joueurs</button>`);
    for (const button of $$('[data-cut]', this.#dialog)) {
      button.onclick = () => this.#settle(without(census, removable(census).find((card) => card === button.dataset.cut)!));
    }
  }

  #evict(id: string): void {
    const { name } = this.#table!.players.find((player) => player.id === id)!;
    this.#leaving = id;
    this.#ask(html`<h2>Retirer ${name} ?</h2><p>Sa place se libère. Son téléphone pourra revenir avec le même code.</p>
      <div class="row"><button class="seal-plate" data-out>Retirer</button><button class="quiet" data-keep>Garder</button></div>`);
    $('[data-out]', this.#dialog).onclick = () => {
      this.#shut();
      this.#send({ t: 'remove', id });
    };
  }

  #ask(question: ReturnType<typeof html>): void {
    draw(this.#dialog, question);
    $('[data-keep]', this.#dialog).onclick = () => this.#shut();
    this.#dialog.oncancel = () => { this.#leaving = null; };
    if (!this.#dialog.open) this.#dialog.showModal();
  }
}
