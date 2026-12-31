import { ROLE_CATALOG } from '../../src/game/game.catalog.ts';
import { LIMITS, SPECIAL_ROLES, type SpecialRole } from '../../src/game/game.model.ts';
import type { GameSetup } from '../../src/room/room.messages.ts';
import logo from '../assets/ui/logo.webp';
import { roleCard } from '../game/roles.ts';
import { $, $$ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';

export interface SetupTexts { eyebrow: string; create: string }
type Counter = 'expected' | 'wolves';

const RANGES: Record<Counter, readonly [number, number]> = {
  expected: [LIMITS.minPlayers, LIMITS.maxPlayers], wolves: [1, Math.ceil(LIMITS.maxPlayers / 2) - 1],
};
const isSpecial = (id: string | undefined): id is SpecialRole => (SPECIAL_ROLES as readonly string[]).includes(id ?? '');

/** Noms courts sous les cartes. La fiche garde le nom entier. */
const SHORT: Partial<Record<SpecialRole, string>> = { chevalier: 'Chevalier', idiot: 'Idiot' };

/** Durée du rappel rouge après un refus, en millisecondes. */
const REFUSAL_MS = 1600;

interface Census { expected: number; wolves: number; roles: readonly SpecialRole[] }
const packOf = ({ wolves, roles }: Census): number => wolves + (roles.includes('loup-blanc') ? 1 : 0);
const villagersOf = ({ expected, wolves, roles }: Census): number => expected - wolves - roles.length;

/** Réglages d'une nouvelle table. Un ajout qui rendrait la partie impossible est refusé sur place. Les effectifs restent en place si la page revient à l'accueil. */
export class SetupView {
  readonly #root: Element;
  readonly #texts: SetupTexts;
  readonly #create: (setup: GameSetup) => boolean;
  readonly #census: (villagers: number, wolves: number) => void;
  readonly #count: Record<Counter, number> = { expected: 8, wolves: 2 };
  #roles: SpecialRole[] = ['voyante', 'sorciere', 'chasseur'];
  #pending = false;
  #human = false;
  #mayor = false;
  #calm: ReturnType<typeof setTimeout> | undefined;

  /** `census` reçoit les effectifs : le village s'allume et les ronces ouvrent l'œil. */
  constructor(root: Element, texts: SetupTexts, create: (setup: GameSetup) => boolean, census: (villagers: number, wolves: number) => void) {
    this.#root = root;
    this.#texts = texts;
    this.#create = create;
    this.#census = census;
  }

  /** Réponse reçue ou connexion perdue : le bouton redevient utilisable. */
  settle(): void {
    this.#pending = false;
    if (this.#root.querySelector('#create')) this.#refresh();
  }

  draw(): void {
    draw(this.#root, this.#markup());
    for (const button of $$('[data-mj]', this.#root)) {
      button.onclick = () => {
        this.#human = button.dataset.mj === 'human';
        this.#tell('Maître du jeu', this.#human ? 'Il ne joue pas. Il garde la tablette, lit les appels et saisit les choix indiqués en silence.'
          : 'La tablette raconte la partie. Comptez-vous parmi les joueurs.');
        this.#refresh();
      };
    }
    $('#mayor').onclick = () => {
      this.#mayor = !this.#mayor;
      this.#tell('Maire', this.#mayor ? 'Élection au réveil si le poste est vacant. Le maire tranche les égalités.' : 'Pas d’élection.');
      this.#refresh();
    };
    $('#tie').onchange = () => this.#refresh();
    $('#help').onclick = () => $<HTMLDialogElement>('#guide').showModal();
    $('#create').onclick = () => {
      this.#pending = this.#create(this.#setup());
      this.#refresh();
    };
    this.#explain('voyante');
    for (const button of $$('[data-role]', this.#root)) {
      const { role } = button.dataset;
      if (!isSpecial(role)) continue;
      button.onfocus = button.onmouseenter = () => this.#explain(role);
      button.onclick = () => {
        const added = !this.#roles.includes(role);
        const roles = added ? [...this.#roles, role] : this.#roles.filter((r) => r !== role);
        const problem = added && this.#problem({ ...this.#count, roles });
        if (problem) return this.#refuse(button, problem);
        this.#roles = roles;
        this.#explain(role);
        this.#refresh();
      };
    }
    for (const button of $$('[data-k]', this.#root)) {
      button.onclick = () => {
        const key = button.dataset.k as Counter;
        const count = { ...this.#count, [key]: this.#count[key] + Number(button.dataset.n) };
        const problem = this.#problem({ ...count, roles: this.#roles });
        if (problem) return this.#refuse(button.parentElement!, key === 'expected' ? 'Pas moins de joueurs avec ces cartes. Enlevez d’abord un loup ou un rôle.' : problem);
        Object.assign(this.#count, count);
        this.#refresh();
      };
    }
    this.#refresh();
  }

  /** Ce qui empêcherait de jouer avec ces effectifs, et comment s'en sortir. */
  #problem(census: Census): string | null {
    const more = census.expected < LIMITS.maxPlayers ? 'Rajoutez des joueurs ou enlevez' : 'Enlevez';
    if (packOf(census) * 2 >= census.expected) return `Trop de loups. ${more} des loups.`;
    return villagersOf(census) < 0 ? `La table est pleine. ${more} un loup ou un rôle.` : null;
  }

  /** Le geste ne change rien : la carte ou l'effectif tremble, rougit, et la raison s'affiche. */
  #refuse(target: Element, reason: string): void {
    draw($('#ability'), html`<strong role="alert">${reason}</strong>`);
    clearTimeout(this.#calm);
    for (const old of $$('.refused', this.#root)) old.classList.remove('refused');
    void target.clientWidth; // Relance l'animation si on insiste.
    target.classList.add('refused');
    this.#calm = setTimeout(() => target.classList.remove('refused'), REFUSAL_MS);
    navigator.vibrate?.(40);
  }

  #setup(): GameSetup {
    const value = (id: string) => $<HTMLSelectElement>(id, this.#root).value;
    return {
      ...this.#count,
      roles: this.#roles, human: this.#human, electMayor: this.#mayor,
      tie: value('#tie') as GameSetup['tie'],
      reveal: value('#reveal') === 'yes',
      sleepwalking: this.#roles.includes('voyante') && value('#sleepwalking') === 'yes',
    };
  }

  #explain(role: SpecialRole): void {
    const { name, goal, lines: [[moment, text]] } = roleCard(role);
    draw($('#ability'), html`<b>${name}.</b> ${goal} <i>${moment} :</i> ${text}`);
  }

  #tell(name: string, text: string): void {
    draw($('#ability'), html`<b>${name}.</b> ${text}`);
  }

  #refresh(): void {
    for (const button of $$('[data-mj]', this.#root)) {
      button.setAttribute('aria-pressed', String((button.dataset.mj === 'human') === this.#human));
    }
    $('#mayor').setAttribute('aria-pressed', String(this.#mayor));
    $('#mayor b').textContent = this.#mayor ? 'Élu au réveil' : 'Aucun';
    const { expected, wolves } = this.#count;
    const census = { expected, wolves, roles: this.#roles };
    const villagers = villagersOf(census);
    const plural = villagers > 1 ? 's' : '';
    $('#summary').textContent = `${villagers} simple${plural} villageois${this.#roles.includes('voleur') ? ' · 2 de plus, et 2 cartes écartées' : ''}`;
    $('#amount').textContent = `${this.#roles.length} / ${SPECIAL_ROLES.length}`;
    $<HTMLOutputElement>('#expected').value = String(expected);
    $<HTMLOutputElement>('#wolves').value = String(wolves);
    $('#dream').hidden = !this.#roles.includes('voyante');
    for (const button of $$('[data-role]', this.#root)) {
      button.setAttribute('aria-pressed', String((this.#roles as string[]).includes(button.dataset.role!)));
    }
    for (const button of $$<HTMLButtonElement>('[data-k]', this.#root)) {
      const key = button.dataset.k as Counter;
      const [min, max] = RANGES[key];
      button.disabled = button.dataset.n === '1' ? this.#count[key] >= max : this.#count[key] <= min;
    }
    const pack = packOf(census);
    this.#census(expected - pack, pack);
    const needsTie = !$<HTMLSelectElement>('#tie').value;
    $('#tie-hint').hidden = !needsTie;
    $('#opening').hidden = !this.#roles.includes('ange');
    $<HTMLButtonElement>('#create').disabled = this.#pending || needsTie;
  }

  #markup() {
    const counter = (key: Counter, label: string) => html`<div class="census census--${key}">
      <button data-k="${key}" data-n="-1" aria-label="Diminuer — ${label}">−</button>
      <output id="${key}"></output><button data-k="${key}" data-n="1" aria-label="Augmenter — ${label}">+</button><label>${label}</label></div>`;
    const roles = Object.keys(ROLE_CATALOG).filter(isSpecial).map((id) => {
      const { name, goal, image } = roleCard(id);
      return html`<button data-role="${id}" title="${goal}"><img src="${image}" alt=""><span>${SHORT[id] ?? name}</span></button>`;
    });
    return html`<section class="setup">
  <h1 class="logo"><img src="${logo}" alt="Loup-Garou"><span class="sr-only">${this.#texts.eyebrow}</span></h1>
  ${counter('expected', 'Joueurs')}${counter('wolves', 'Loups')}
  <div class="roster">${roles}</div>
  <p id="ability"></p>
  <div class="rules">
    <div class="rule rule--host" role="group" aria-label="Maître du jeu"><span>Maître du jeu</span>
      <button data-mj="auto">Tablette</button><button data-mj="human">Humain</button></div>
    <button class="rule rule--mayor" id="mayor"><span>Maire</span><b></b></button>
    <label class="rule rule--tie"><span>Égalité sans maire</span>
      <select id="tie" required><option value="">À choisir</option><option value="runoff">Second tour</option><option value="none">Personne ne meurt</option></select></label>
    <label class="rule rule--reveal"><span>Cartes des morts</span>
      <select id="reveal"><option value="no">Secrètes</option><option value="yes">Révélées</option></select></label>
    <label class="rule rule--dream" id="dream"><span>Visions<span class="sr-only"> de la Voyante</span></span>
      <select id="sleepwalking"><option value="no">Secrètes</option><option value="yes">Rôle annoncé le matin</option></select></label>
  </div>
  <div class="start">
    <button class="link" id="help">Règles du jeu</button>
    <div><p><span id="summary"></span> <span id="amount" class="sr-only"></span></p>
      <p id="opening" hidden>Avec l’Ange, on débat et on vote avant la première nuit.</p></div>
    <div class="creation"><button class="seal-plate" id="create" aria-describedby="tie-hint">${this.#texts.create}</button>
      <p id="tie-hint">Choisissez la règle d’égalité</p></div>
  </div></section>`;
  }
}
