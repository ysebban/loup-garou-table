import type { PublicTable } from '../../src/game/game.messages.ts';
import { $ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';

/** Compte des arrivées au salon, puis registre du village. */
export class VillageView {
  constructor() {
    const roster = $<HTMLDialogElement>('#roster');
    $('#b-roster').onclick = () => roster.showModal();
    $('#b-roster-close').onclick = () => roster.close();
    roster.onclick = (event) => { if (event.target === roster) roster.close(); };
  }

  draw({ phase, players, expected, mayor }: PublicTable, me: string): void {
    const lobby = phase === 'LOBBY';
    $('#slot-count').textContent = String(players.length);
    $('#slot-total').textContent = `sur ${expected} joueurs`;
    $('#b-roster').textContent = lobby ? 'Le village' : `${players.filter((p) => p.alive).length} en vie`;
    draw($('#roster-list'), html`${players.map(({ id, name, alive, muted, voteless }) => {
      const notes = [id === me && 'toi', id === mayor && 'maire', muted && 'ne parle plus', voteless && 'ne vote plus', !alive && 'hors jeu'].filter(Boolean).join(', ');
      return html`<li class="${alive ? '' : 'is-out'}"><span>${name}</span><span>${notes}</span></li>`;
    })}`);
  }
}
