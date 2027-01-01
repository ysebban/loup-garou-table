import type { PublicTable } from '../../src/game/game.messages.ts';
import { REPORT_TITLES } from '../../src/game/game.model.ts';
import { html } from '../shared/html.ts';

type Told = Pick<PublicTable, 'phase' | 'title' | 'history'>;
type Episode = Told['history'][number];

/** Bilans qui ne suivent ni une nuit ni un vote : rien de plus à raconter. */
const PLAIN: readonly string[] = [REPORT_TITLES.shot, REPORT_TITLES.dusk];

/** Ce que l'annonce en cours résume : ce que les rôles ont fait cette nuit, ou qui a voté contre qui. */
export const recapOf = ({ phase, title, history }: Told): Episode | undefined =>
  (phase === 'TIE' || (phase === 'REPORT' && !PLAIN.includes(title)) ? history.findLast(({ details }) => details.length) : undefined);

/** L'histoire de la partie : le plus récent d'abord, puis du début à la fin une fois la partie finie. `shown` est déjà à l'écran. */
export function chronicle({ phase, history }: Told, shown?: Episode) {
  const episodes = phase === 'ENDED' ? history : [...history].reverse();
  return html`${episodes.map((episode) => html`<li>${episode.text}${episode !== shown && episode.details.length > 0
    && html`<ul>${episode.details.map((line) => html`<li>${line}</li>`)}</ul>`}</li>`)}`;
}
