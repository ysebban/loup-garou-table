import type { TabletTable } from '../../src/game/game.messages.ts';
import type { Display } from '../../src/room/room.messages.ts';
import { html } from '../shared/html.ts';

/** Salon : le QR sur le panneau du village, le registre des habitants dans la rue. Les fenêtres du décor s'allument à chaque arrivée. */
export function lobby({ title, players, expected, human, electMayor, reveal, tie, sleepwalking }: TabletTable,
  { code, joinUrl, qr }: Pick<Display, 'code' | 'joinUrl' | 'qr'>) {
  const missing = Math.max(0, expected - players.length);
  const free = Array.from({ length: missing }, () => html`<li><span class="sr-only">Place libre</span></li>`);
  return html`<section class="lobby">
  <div class="invite"><b>On cherche des habitants</b><img src="${qr}" alt="QR code de la table"><strong>${code}</strong></div>
  <div class="arrivals"><h1>${title}</h1>
    <p>Scannez l’affiche, ou ouvrez <a href="${joinUrl}" target="_blank" rel="noopener">${joinUrl.replace(/^https?:\/\//, '')}</a>. ${missing ? `Encore ${missing} place${missing > 1 ? 's' : ''}.` : 'Tout le monde est là.'}</p>
    <ul class="places ${expected > 12 && 'places--many'}">${players.map(({ name, online }) =>
      html`<li class="${online && 'is-lit'}"><b>${name}</b>${!online && ' · absent'}</li>`)}${free}</ul>
    <p class="settings">Les cartes sont distribuées dès que les ${expected} téléphones sont connectés. ${human ? 'Le MJ garde la tablette.' : 'La tablette reste au centre.'}
      Le jour, un bouton passe à la suite quand vous êtes prêts. Les cartes des morts sont ${reveal ? 'révélées' : 'gardées secrètes'}.
      ${sleepwalking && 'Le matin, le rôle vu par la Voyante est annoncé.'}
      ${electMayor && 'Le maire tranche les égalités.'} ${electMayor ? 'Sans maire' : 'En cas d’égalité'}, ${tie === 'runoff' ? 'un second tour a lieu, puis personne n’est éliminé.' : 'personne n’est éliminé.'}</p>
    ${!human && html`<button id="test-voice" class="link">Tester la voix</button>`}</div></section>`;
}
