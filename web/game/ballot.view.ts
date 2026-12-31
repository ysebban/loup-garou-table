import type { PlayerAction, PublicTable } from '../../src/game/game.messages.ts';
import { $, $$ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';

/** Entrée du bulletin qui ne désigne personne. */
export const PASS = '';
export type Ballot = Exclude<PlayerAction, { kind: 'ready' }>;

const TEXTS = {
  vote: {
    title: 'Qui éliminer ?', confirm: 'Confirmer mon vote',
    lead: 'Modifiable jusqu’au dernier bulletin ou à la clôture sur la tablette. Tu peux aussi passer.',
  },
  hunter: { title: 'Ton dernier tir', confirm: 'Confirmer le tir', lead: 'Choisis une personne encore en vie.' },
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
  }

  draw(action: Ballot, players: PublicTable['players'], me: string, pending: boolean, mode: PublicTable['ballot']): void {
    const { title, lead, confirm } = action.kind === 'hunter' ? TEXTS.hunter
      : mode === 'election' ? { ...TEXTS.vote, title: 'Qui élire à la mairie ?' }
      : mode === 'decision' ? { title: 'À toi de trancher', confirm: 'Confirmer le verdict', lead: 'Choisis qui éliminer, ou passe : personne ne meurt. Ce choix est définitif.' }
      : TEXTS.vote;
    const recorded = action.kind !== 'vote' ? null : action.passed ? PASS : action.choice;
    const selected = this.#draft ?? recorded;
    const name = (id: string) => (id === PASS ? 'Je passe' : players.find((p) => p.id === id)?.name ?? '');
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
    $('#vote-status').textContent = pending ? 'Envoi…' : selected === null ? ''
      : selected === recorded ? `✓ Vote enregistré · ${name(selected)}` : `${name(selected)} · à confirmer`;
    const button = $<HTMLButtonElement>('#vote-confirm');
    button.disabled = pending || this.#draft === null || this.#draft === recorded;
    button.textContent = confirm;
    button.onclick = () => { if (this.#draft !== null) this.#submit(this.#draft); };
    $('#b-peek').textContent = 'Masquer';
  }
}
