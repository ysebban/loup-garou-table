import type { NightCalls } from '../../src/game/game.messages.ts';
import { type CallStatus, NIGHT_TITLES } from '../../src/game/game.model.ts';
import { $ } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';

const STATUS: Record<CallStatus, string> = {
  waiting: 'en attente', called: 'appel en cours', answered: 'a répondu', silent: 'pas de réponse',
};

/** Suivi de la nuit, le même sur tous les téléphones : les rôles appelés, jamais les noms ni les choix. */
export function drawCalls(calls: NightCalls): void {
  draw($('#night-calls'), html`${calls.map(({ kind, status }) =>
    html`<li class="is-${status}"><b>${NIGHT_TITLES[kind]}</b><span>${STATUS[status]}</span></li>`)}`);
}
