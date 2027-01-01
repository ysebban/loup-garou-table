import type { PlayerAction, PublicTable } from '../../src/game/game.messages.ts';
import { $, $$ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';

/** Entrée du bulletin qui ne désigne personne. */
export const PASS = '';
export type Ballot = Exclude<PlayerAction, { kind: 'ready' | 'debate' }>;

interface Texts { readonly title: string; readonly lead: string; readonly act: (name: string) => string; readonly pass: string }
/** Le bouton redit le geste en entier : on le relit avant de toucher. */
const TEXTS: Record<'hunter' | PublicTable['ballot'], Texts> = {
  verdict: { title: 'Qui éliminer ?', lead: 'Touche un nom, puis le bouton rouge.', act: (name) => `Voter contre ${name}`, pass: 'Ne voter contre personne' },
  election: { title: 'Qui sera maire ?', lead: 'Touche un nom, puis le bouton rouge.', act: (name) => `Voter pour ${name}`, pass: 'Ne voter pour personne' },
  decision: { title: 'À toi de trancher', lead: 'Ton choix est définitif.', act: (name) => `Éliminer ${name}`, pass: 'N’éliminer personne' },
  hunter: { title: 'Ton dernier tir', lead: 'Qui emportes-tu avec toi ?', act: (name) => `Tirer sur ${name}`, pass: '' },
};

/** Bulletin ou tir du Chasseur, ouvert volontairement et refermé dès que l'écran perd l'attention. */
export class BallotView {
  #draft: string | null = null;
  readonly #submit: (target: string) => void;

  /** `submit` reçoit l'identifiant choisi, ou PASS. */
  constructor(submit: (target: string) => void) { this.#submit = submit; }

  reset(): void { this.#draft = null; }

  /** Retire les noms de la page : ils ne doivent pas y rester quand le bulletin est fermé. */
  clear(): void {
    $('#vote-list').replaceChildren();
    $('#vote-status').textContent = '';
    const button = $<HTMLButtonElement>('#vote-confirm');
    button.textContent = '';
    button.onclick = null;
  }

  draw(action: Ballot, players: PublicTable['players'], me: string, pending: boolean, mode: PublicTable['ballot']): void {
    const { title, lead, act, pass } = TEXTS[action.kind === 'hunter' ? 'hunter' : mode];
    const recorded = action.kind !== 'vote' ? null : action.passed ? PASS : action.choice;
    const selected = this.#draft ?? recorded;
    const name = (id: string) => (id === PASS ? pass : players.find((p) => p.id === id)?.name ?? '');
    const options = action.kind === 'vote' ? [...action.targets, PASS] : action.targets;
    $('#v-vote h1').textContent = title;
    $('#v-vote .lead').textContent = lead;
    const focused = document.querySelector<HTMLElement>('#vote-list button:focus')?.dataset.id;
    draw($('#vote-list'), html`${options.map((id) => html`<li><button class="ballot ${id === PASS && 'ballot--pass'}" data-id="${id}" aria-pressed="${String(id === selected)}" ${pending ? 'disabled' : ''}>${name(id)}${id === me && ' (toi)'}</button></li>`)}`);
    for (const button of $$('.ballot')) {
      if (focused !== undefined && button.dataset.id === focused) button.focus({ preventScroll: true });
      button.onclick = (event) => {
        const { id } = button.dataset;
        this.#draft = id === this.#draft ? null : id!;
        this.draw(action, players, me, pending, mode);
        if (!event.detail) document.querySelector('#vote-list button:focus')?.scrollIntoView({ block: 'nearest' });
      };
    }
    const noted = selected !== null && selected === recorded;
    $('#vote-status').textContent = pending ? 'Envoi…' : noted ? '✓ C’est noté. Tu peux encore changer.' : '';
    const button = $<HTMLButtonElement>('#vote-confirm');
    button.disabled = pending || selected === null || noted;
    button.textContent = selected === null ? 'Choisis d’abord' : selected === PASS ? pass : act(name(selected));
    button.onclick = () => { if (this.#draft !== null) this.#submit(this.#draft); };
    $('#b-peek').textContent = 'Masquer';
  }
}
