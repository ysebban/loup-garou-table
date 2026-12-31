import type { NightInput, NightPanel, TabletTable } from '../../src/game/game.messages.ts';
import { type Role, WOLF_ROLES } from '../../src/game/game.model.ts';
import { $, $$ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';
import { roleCard } from './roles.ts';

export type NightTable = Extract<TabletTable, { phase: 'NIGHT' }>;
type Acting = Extract<NightPanel, { stage: 'acting' }>;
/** Commande sans son enveloppe : la vue ajoute le numéro d'étape. */
type Choice = NightInput extends infer I ? I extends NightInput ? Omit<I, 't' | 'turn'> : never : never;

/** Réponses du Chien-loup. Elles prennent la place des noms dans la même grille. */
const CAMPS_OFFERED: Record<string, string> = { village: 'Le village', loups: 'La meute' };

const QUESTIONS: Record<Acting['kind'], string> = {
  cupidon: 'Choisis deux amoureux.', voyante: 'Quelle carte veux-tu voir ?', salvateur: 'Qui veux-tu protéger ?',
  'chien-loup': 'Avec qui veux-tu jouer ?', 'enfant-sauvage': 'Qui prends-tu pour modèle ?',
  'loup-blanc': 'Quel loup veux-tu éliminer ?', voleur: 'Veux-tu prendre une de ces cartes ?', loups: 'Choisissez une seule victime.', renard: 'Choisis trois personnes à flairer, ou passe.', sorciere: 'Veux-tu utiliser tes potions ?',
};

/** Personnes à désigner. Les autres appels n'en demandent qu'une. */
const GROUPS: Partial<Record<Acting['kind'], number>> = { cupidon: 2, renard: 3 };

/** Saisie nocturne, réservée à l'unique tablette. La sélection s'efface à chaque changement d'étape. */
export class NightView {
  readonly #advance: (table: NightTable) => void;
  readonly #send: (input: NightInput) => boolean;
  #step = '';
  #draft: string[] = [];
  #save = false;
  #sent = false;

  constructor(send: (input: NightInput) => boolean, advance: (table: NightTable) => void) {
    this.#send = send;
    this.#advance = advance;
  }

  reset(): void {
    this.#draft = [];
    this.#save = false;
    this.#sent = false;
  }

  draw(root: Element, table: NightTable): void {
    const { panel, turn } = table;
    const step = `${turn} ${panel.stage}`;
    if (step !== this.#step) {
      this.reset();
      window.scrollTo(0, 0);
    }
    this.#step = step;
    const spoken = ['calling', 'waiting', 'rest'].includes(panel.stage);
    draw(root, html`<section class="night-panel night-panel--${panel.stage === 'acting' ? panel.kind : panel.stage}">
      <header><div><h1>${table.title}</h1>${spoken && html`<p>${table.text}</p>`}${panel.stage === 'acting' && html`<p>${QUESTIONS[panel.kind]}</p>`}</div>
        <strong id="remaining"></strong></header>
      ${this.#body(table)}
      ${table.human && panel.stage !== 'vision' && html`<button id="advance" class="link">${panel.stage === 'calling'
        ? 'Appel terminé' : ['waiting', 'acting'].includes(panel.stage) ? 'Passer sans action' : 'Continuer'}</button>`}</section>`);
    const advance = root.querySelector<HTMLButtonElement>('#advance');
    if (advance) advance.onclick = () => {
      if (['waiting', 'acting'].includes(panel.stage) && !confirm('Passer ce rôle sans enregistrer de choix ?')) return;
      this.#advance(table);
    };

    const command = (choice: Choice) => {
      if (this.#sent) return;
      this.#sent = this.#send({ t: 'night_input', turn, ...choice } as NightInput);
      if (this.#sent) for (const button of $$<HTMLButtonElement>('button', root)) button.disabled = true;
    };
    if (panel.stage === 'waiting') $('#wake', root).onclick = () => command({ kind: 'wake' });
    if (panel.stage === 'vision') $('#hide', root).onclick = () => { command({ kind: 'hide' }); root.replaceChildren(); };
    if (panel.stage === 'acting') this.#listen(root, table, panel, command);
  }

  #listen(root: Element, table: NightTable, { kind }: Acting, command: (choice: Choice) => void): void {
    const redraw = () => {
      const remaining = $('#remaining', root).textContent;
      this.draw(root, table);
      $('#remaining', root).textContent = remaining;
    };
    for (const button of $$('[data-target]', root)) {
      const id = button.dataset.target!;
      button.onclick = () => {
        if (this.#draft.includes(id)) this.#draft = this.#draft.filter((x) => x !== id);
        else this.#draft = [...this.#draft, id].slice(-(GROUPS[kind] ?? 1));
        redraw();
      };
    }
    const life = root.querySelector<HTMLElement>('#life');
    if (life) life.onclick = () => { this.#save = !this.#save; redraw(); };
    $('#night-confirm', root).onclick = () => {
      const [target, second] = this.#draft;
      if (kind === 'sorciere') return command({ kind, save: this.#save, target: target ?? null });
      if (kind === 'voleur') return command({ kind, card: target ? Number(target) as 0 | 1 : null });
      if (kind === 'renard') return command({ kind, targets: this.#draft });
      if (kind === 'loup-blanc') return command({ kind, target: target ?? null });
      if (!target) return;
      if (kind === 'chien-loup') return command({ kind, camp: target as 'village' | 'loups' });
      if (kind !== 'cupidon') return command({ kind, target });
      if (second) command({ kind, target, second });
    };
  }

  #body({ panel, players, human }: NightTable) {
    switch (panel.stage) {
      case 'rest': return html`<p>Gardez les yeux fermés.</p>`;
      case 'calling': return html`<p>${human ? 'Lisez l’appel à voix haute.' : 'Écoutez l’appel.'}</p>`;
      case 'waiting': return html`<div class="choices"><button class="seal-plate" id="wake">${human ? 'Saisir le choix' : 'Je suis réveillé · ouvrir'}</button></div>`;
      case 'covered': return html`<p>${human ? 'Choix masqué. Passez à la suite.' : 'Écran masqué. Reprenez votre place et fermez les yeux.'}</p>`;
      case 'vision': {
        const hide = html`<button id="hide" class="seal-plate">Masquer maintenant</button>`;
        if ('wolf' in panel) {
          return html`<div class="vision"><div><strong>${panel.wolf ? 'Ça sent le loup' : 'Rien de suspect'}</strong>
            <p>${panel.wolf ? 'Au moins un loup se cache dans ce groupe.' : 'Aucun loup dans ce groupe. Tu perds ton flair.'}</p></div></div>${hide}`;
        }
        const { name, image } = roleCard(panel.role);
        return html`<div class="vision"><img src="${image}" alt=""><div><strong>${panel.name}</strong><p>est ${name}.</p></div></div>
        ${hide}`;
      }
      case 'acting': if (panel.kind === 'voleur') return this.#spoils(panel);
        return this.#choices(panel, (id) => CAMPS_OFFERED[id] ?? players.find((p) => p.id === id)?.name ?? '');
    }
  }

  /** Cartes écartées, avec leur but : son téléphone reste noir, le Voleur ne lira la suite qu'au matin. */
  #spoils({ cards, must }: Extract<Acting, { kind: 'voleur' }>) {
    const [chosen] = this.#draft;
    const forced = must ? 'Tu dois prendre un loup.' : '';
    const card = (role: Role, i: number) => {
      const { name, goal, image } = roleCard(role);
      return html`<button data-target="${i}" aria-pressed="${String(chosen === String(i))}" ${must && !WOLF_ROLES.includes(role) && 'disabled'}>
        <img src="${image}" alt=""><span><strong>${chosen === String(i) && '✓ '}${name}</strong>${goal}</span></button>`;
    };
    return html`<div class="choices"><div class="spoils">${cards.map(card)}</div></div>
      <footer>${forced && html`<p>${forced}</p>`}<button class="seal-plate" id="night-confirm" ${must && !chosen && 'disabled'}>${chosen ? 'Prendre cette carte' : must ? 'Choisis une carte' : 'Garder ma carte'}</button></footer>`;
  }

  #choices(panel: Acting, name: (id: string) => string) {
    const { kind } = panel;
    const targets = kind === 'chien-loup' ? Object.keys(CAMPS_OFFERED) : panel.targets;
    const draft = this.#draft;
    const witch = panel.kind === 'sorciere' ? panel : null;
    const chosen = draft.map(name).join(kind === 'cupidon' ? ' et ' : ', ');
    const summary = [this.#save && witch ? `Sauver ${witch.victim}` : '', chosen && (witch ? `Empoisonner ${chosen}` : chosen)]
      .filter(Boolean).join(' · ');
    const group = GROUPS[kind] ?? 1;
    const pass = (witch && !summary) || (['renard', 'loup-blanc'].includes(kind) && !draft.length);
    const ready = witch || pass || draft.length === group;
    return html`<div class="choices">
      ${witch && html`<div class="potions"><p>${witch.victim ? html`Victime de la meute · <strong>${witch.victim}</strong>` : 'Aucune victime à sauver.'}</p>
        ${witch.life && html`<button id="life" aria-pressed="${String(this.#save)}">${this.#save && '✓ '}Utiliser la potion de vie</button>`}</div>
        <p>${witch.death ? 'Potion de mort · sélection facultative' : 'Potion de mort déjà utilisée'}</p>`}
      <div class="targets ${targets.length > (witch ? 8 : 12) && 'targets--many'}">${targets.map((id) => html`<button data-target="${id}" aria-pressed="${String(draft.includes(id))}"><span>${name(id)}</span></button>`)}</div></div>
      <footer>${summary && html`<p>${summary}${kind === 'renard' && ` · ${draft.length} / ${group}`}</p>`}<button class="seal-plate" id="night-confirm" ${ready ? '' : 'disabled'}>${!pass ? 'Confirmer' : witch ? 'Passer sans potion' : 'Passer'}</button></footer>`;
  }
}
