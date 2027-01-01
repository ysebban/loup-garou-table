import type { NightInput, NightPanel, TabletTable } from '../../src/game/game.messages.ts';
import { type Role, WOLF_ROLES } from '../../src/game/game.model.ts';
import { $, $$ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';
import { roleCard } from './roles.ts';

export type NightTable = Extract<TabletTable, { phase: 'NIGHT' }>;
/** Ce que la vue lit : la table de la tablette, ou l'extrait envoyé à un téléphone. */
type NightScreen = Pick<NightTable, 'turn' | 'night' | 'title' | 'players' | 'panel'> & Partial<Pick<NightTable, 'text' | 'human'>>;
type Acting = Extract<NightPanel, { stage: 'acting' }>;
/** Commande sans son enveloppe : la vue ajoute le numéro d'étape. */
type Choice = NightInput extends infer I ? I extends NightInput ? Omit<I, 't' | 'turn'> : never : never;

/** Réponses du Chien-loup. Elles prennent la place des noms dans la même grille. */
const CAMPS_OFFERED: Record<string, string> = { village: 'Le village', loups: 'La meute' };

const QUESTIONS: Record<Acting['kind'], string> = {
  cupidon: 'Qui sera amoureux ? Choisis deux personnes.', voyante: 'De qui veux-tu voir la carte ?', salvateur: 'Qui veux-tu protéger cette nuit ?',
  'chien-loup': 'Avec qui veux-tu jouer ?', 'enfant-sauvage': 'Qui prends-tu pour modèle ?', 'loup-blanc': 'Quel loup veux-tu tuer ?',
  voleur: 'Veux-tu prendre une de ces cartes ?', loups: 'Qui voulez-vous manger ?', renard: 'Qui veux-tu flairer ? Choisis trois personnes.',
  sorciere: 'Veux-tu empoisonner quelqu’un ?',
};

/** Le bouton redit le geste en entier : on le relit avant de toucher. */
const SENTENCES: Record<Exclude<Acting['kind'], 'voleur'>, (names: string) => string> = {
  cupidon: (names) => `Unir ${names}`, voyante: (name) => `Voir la carte de ${name}`, salvateur: (name) => `Protéger ${name}`,
  'chien-loup': (camp) => `Jouer avec ${camp.toLowerCase()}`, 'enfant-sauvage': (name) => `Prendre ${name} pour modèle`,
  'loup-blanc': (name) => `Tuer ${name}`, loups: (name) => `Manger ${name}`, renard: (names) => `Flairer ${names}`, sorciere: (name) => `Empoisonner ${name}`,
};

/** Appels où ne désigner personne est une réponse. */
const PASSES: Partial<Record<Acting['kind'], string>> = {
  'loup-blanc': 'Ne tuer personne', renard: 'Ne flairer personne', sorciere: 'N’empoisonner personne',
};

/** Personnes à désigner. Les autres appels n'en demandent qu'une. */
const GROUPS: Partial<Record<Acting['kind'], number>> = { cupidon: 2, renard: 3 };

/** Saisie nocturne, sur la tablette ou sur le téléphone de la personne appelée. La sélection s'efface à chaque changement d'étape. */
export class NightView {
  readonly #advance: (() => void) | null;
  readonly #send: (input: NightInput) => boolean;
  #step = '';
  #draft: string[] = [];
  /** Première question de la Sorcière. Sans réponse, la seconde n'est pas encore posée. */
  #save: boolean | null = null;
  #sent = false;

  /** `advance` : le MJ passe à la suite. Absent sur un téléphone. */
  constructor(send: (input: NightInput) => boolean, advance: (() => void) | null = null) {
    this.#send = send;
    this.#advance = advance;
  }

  reset(): void {
    this.#draft = [];
    this.#save = null;
    this.#sent = false;
  }

  /** La meute se voit voter : chaque réponse du serveur rend la main à celui qui veut changer d'avis. */
  settle(panel: NightPanel): void {
    // Le vote d'un autre loup peut arriver avant la réponse au sien.
    if (panel.stage !== 'acting' || panel.kind !== 'loups' || !this.#sent || panel.choice !== this.#draft[0]) return;
    this.#sent = false;
    this.#draft = [];
  }

  draw(root: Element, table: NightScreen): void {
    const { panel, turn } = table;
    const step = `${turn} ${panel.stage}`;
    if (step !== this.#step) {
      this.reset();
      window.scrollTo(0, 0);
    }
    this.#step = step;
    const spoken = ['calling', 'waiting', 'rest'].includes(panel.stage);
    draw(root, html`<section class="night-panel night-panel--${panel.stage === 'acting' ? panel.kind : panel.stage}">
      <header><div><h1>${table.title}</h1>${spoken && html`<p>${table.text}</p>`}${panel.stage === 'acting' && html`<p>${this.#question(panel)}</p>`}</div>
        <strong id="remaining"></strong></header>
      ${this.#body(table)}
      ${table.human && panel.stage !== 'vision' && html`<button id="advance" class="link">${panel.stage === 'calling'
        ? 'Appel terminé' : ['waiting', 'acting'].includes(panel.stage) ? 'Passer sans action' : 'Continuer'}</button>`}</section>`);
    const advance = root.querySelector<HTMLButtonElement>('#advance');
    if (advance) advance.onclick = () => {
      if (['waiting', 'acting'].includes(panel.stage) && !confirm('Passer ce rôle sans enregistrer de choix ?')) return;
      this.#advance?.();
    };

    const command = (choice: Choice) => {
      if (this.#sent) return;
      this.#sent = this.#send({ t: 'night_input', turn, ...choice } as NightInput);
      if (this.#sent) for (const button of $$<HTMLButtonElement>('button', root)) button.disabled = true;
    };
    if (panel.stage === 'waiting') $('#wake', root).onclick = () => command({ kind: 'wake' });
    if (panel.stage === 'vision') $('#hide', root).onclick = () => { command({ kind: 'hide' }); root.replaceChildren(); };
    if (panel.stage === 'acting') this.#listen(root, table, panel, command);
    // Un choix parti reste figé, même si la page se redessine avant la réponse.
    if (this.#sent) for (const button of $$<HTMLButtonElement>('button', root)) button.disabled = true;
  }

  /** La Sorcière répond d'abord pour la potion de vie, puis pour la potion de mort. */
  #heals(panel: Acting): boolean { return panel.kind === 'sorciere' && panel.life && this.#save === null; }

  #question(panel: Acting): string {
    if (panel.kind === 'loups' && panel.runoff) return 'Égalité. Choisissez entre ces noms.';
    if (panel.kind !== 'sorciere') return QUESTIONS[panel.kind];
    if (this.#heals(panel)) return `La meute a attaqué ${panel.victim}. Veux-tu sauver cette personne ?`;
    return panel.death ? QUESTIONS.sorciere : 'Tu n’as rien à faire cette nuit.';
  }

  /** Noms choisis à l'écran, sinon le vote déjà enregistré. */
  #picked(panel: Acting): string[] {
    return this.#draft.length || panel.kind !== 'loups' || !panel.choice ? this.#draft : [panel.choice];
  }

  #listen(root: Element, table: NightScreen, panel: Acting, command: (choice: Choice) => void): void {
    const { kind } = panel;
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
    if (panel.kind === 'sorciere') {
      const heal = (save: boolean | null) => () => {
        this.#save = save;
        if (save !== null && !panel.death) return command({ kind: 'sorciere', save, target: null });
        redraw();
      };
      for (const [id, save] of [['#life', true], ['#let', false], ['#back-life', null]] as const) {
        const button = root.querySelector<HTMLElement>(id);
        if (button) button.onclick = heal(save);
      }
    }
    const confirm = root.querySelector<HTMLElement>('#night-confirm');
    if (confirm) confirm.onclick = () => {
      const [target, second] = this.#picked(panel);
      if (kind === 'sorciere') return command({ kind, save: this.#save ?? false, target: target ?? null });
      if (kind === 'voleur') return command({ kind, card: target ? Number(target) as 0 | 1 : null });
      if (kind === 'renard') return command({ kind, targets: this.#draft });
      if (kind === 'loup-blanc') return command({ kind, target: target ?? null });
      if (!target) return;
      if (kind === 'chien-loup') return command({ kind, camp: target as 'village' | 'loups' });
      if (kind !== 'cupidon') return command({ kind, target });
      if (second) command({ kind, target, second });
    };
  }

  #body({ panel, players, human, night }: NightScreen) {
    switch (panel.stage) {
      case 'rest': return html`<p>Gardez les yeux fermés.</p>`;
      case 'calling': return html`<p>${human ? 'Lisez l’appel à voix haute.' : 'Écoutez l’appel.'}</p>`;
      case 'waiting': return html`<div class="choices"><button class="seal-plate" id="wake">${human ? 'Saisir le choix' : 'Je suis réveillé · ouvrir'}</button></div>`;
      case 'covered': return html`<p>${!this.#advance ? 'C’est noté. Ferme les yeux.' : human ? 'Choix masqué. Passez à la suite.' : 'Écran masqué. Reprenez votre place et fermez les yeux.'}</p>`;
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
      case 'acting': if (panel.kind === 'voleur') return this.#spoils(panel, night);
        return this.#choices(panel, (id) => CAMPS_OFFERED[id] ?? players.find((p) => p.id === id)?.name ?? '');
    }
  }

  /** Cartes écartées, avec leur but : son téléphone reste noir, le Voleur ne lira la suite qu'au matin. */
  #spoils({ cards, must }: Extract<Acting, { kind: 'voleur' }>, night: number) {
    const [chosen] = this.#draft;
    const forced = must ? 'Tu dois prendre un loup.' : '';
    const card = (role: Role, i: number) => {
      // Après la première nuit, l'Ange ne peut plus gagner comme sa carte le dit.
      const { name, goal, image } = roleCard(role, { night: role === 'ange' && night > 1 ? night : 0 });
      return html`<button data-target="${i}" aria-pressed="${String(chosen === String(i))}" ${must && !WOLF_ROLES.includes(role) && 'disabled'}>
        <img src="${image}" alt=""><span><strong>${chosen === String(i) && '✓ '}${name}</strong>${goal}</span></button>`;
    };
    return html`<div class="choices"><div class="spoils">${cards.map(card)}</div></div>
      <footer>${forced && html`<p>${forced}</p>`}<button class="seal-plate" id="night-confirm" ${must && !chosen && 'disabled'}>${chosen ? 'Prendre cette carte' : must ? 'Choisis une carte' : 'Garder ma carte'}</button></footer>`;
  }

  #choices(panel: Exclude<Acting, { kind: 'voleur' }>, name: (id: string) => string) {
    const { kind } = panel;
    if (this.#heals(panel)) {
      const { victim } = panel as Extract<Acting, { kind: 'sorciere' }>;
      return html`<div class="choices"></div><footer><button class="seal-plate" id="life">Sauver ${victim}</button>
        <button class="seal-plate" id="let">Ne pas sauver ${victim}</button></footer>`;
    }
    const targets = kind === 'chien-loup' ? Object.keys(CAMPS_OFFERED) : panel.targets;
    const picked = this.#picked(panel);
    const group = GROUPS[kind] ?? 1;
    const names = picked.map(name);
    const chosen = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names.join('');
    const missing = group - picked.length;
    const pass = !picked.length && PASSES[kind];
    const recorded = kind === 'loups' && panel.choice !== null && panel.choice === picked[0];
    const idle = panel.kind === 'sorciere' && !panel.death;
    // Le sauvetage ne part qu'avec ce bouton : il redit les deux décisions.
    const saved = panel.kind === 'sorciere' && this.#save ? panel.victim : null;
    const label = idle ? 'Fermer les yeux' : saved ? `Sauver ${saved}, ${chosen ? `empoisonner ${chosen}` : 'n’empoisonner personne'}`
      : pass || (!missing ? SENTENCES[kind](chosen)
      : kind === 'chien-loup' ? 'Choisis ton camp' : missing === group ? 'Choisis d’abord' : `Encore ${missing} nom${missing > 1 ? 's' : ''}`);
    return html`<div class="choices">${panel.kind === 'sorciere' && this.#potions(panel)}${panel.kind === 'loups' && this.#votes(panel)}
      <div class="targets ${targets.length > 12 && 'targets--many'}">${targets.map((id) => html`<button data-target="${id}" aria-pressed="${String(picked.includes(id))}"><span>${name(id)}</span></button>`)}</div></div>
      <footer>${recorded && html`<p>C’est noté. Tu peux encore changer.</p>`}<button class="seal-plate" id="night-confirm" ${(missing && !pass && !idle) || recorded ? 'disabled' : ''}>${label}</button></footer>`;
  }

  /** Rappel avant la seconde question. */
  #potions({ victim, life }: Extract<Acting, { kind: 'sorciere' }>) {
    if (life) return html`<p>${this.#save ? `Tu veux sauver ${victim}. Valide avec le bouton rouge.` : `Tu ne sauves pas ${victim}.`} <button id="back-life" class="link">Changer</button></p>`;
    return html`<p>${victim ? `La meute a attaqué ${victim}. Ta potion de vie est déjà utilisée.` : 'Il n’y a personne à sauver cette nuit.'}</p>`;
  }

  /** Votes de la meute en direct, sur le téléphone de chaque loup. */
  #votes({ pack, choice }: Extract<Acting, { kind: 'loups' }>) {
    if (!pack.length) return '';
    const answered = pack.filter((wolf) => wolf.choice).length + (choice ? 1 : 0);
    return html`<ul class="pack">${pack.map((wolf) => html`<li>${wolf.choice ? html`<b>${wolf.name}</b> a choisi <b>${wolf.choice}</b>` : html`<b>${wolf.name}</b> n’a pas encore choisi`}</li>`)}</ul>
      <p>${answered} ${answered > 1 ? 'loups ont' : 'loup a'} choisi sur ${pack.length + 1}</p>`;
  }
}
