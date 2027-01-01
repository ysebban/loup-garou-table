import type { TabletTable } from '../../src/game/game.messages.ts';
import type { Claims, Display, GameSetup } from '../../src/room/room.messages.ts';
import type { Static } from '../../src/shared/schema.ts';
import type { ErrorMessage } from '../../src/transport/transport.messages.ts';
import type { Narration } from '../../src/narration/narration.messages.ts';
import type { fromTablet } from '../../src/channels.ts';
import { VOICE } from '../../src/narration/narration.lines.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';
import { Decor, preloadDecor } from '../decor/decor.ts';
import { momentOf } from '../decor/moments.ts';
import { day } from '../game/day.view.ts';
import { NightView } from '../game/night.view.ts';
import { preloadCards } from '../game/roles.ts';
import { bell, isMuted, playAmbience, setMuted, stopAmbience, unlock } from '../narration/ambience.ts';
import { Chaos, LEVELS, chaosLevel, setChaosLevel } from '../narration/chaos.ts';
import { Narrator } from '../narration/narrator.ts';
import { LobbyView } from '../room/lobby.view.ts';
import { type SetupTexts, SetupView } from '../room/setup.view.ts';
import type { Contract } from '../shared/contract.ts';
import { stayAwake } from '../shared/awake.ts';
import { $, $$, toast } from '../shared/dom.ts';
import { draw, html } from '../shared/html.ts';
import { Link } from '../shared/link.ts';
import { storage } from '../shared/storage.ts';
import { icon } from './icons.ts';

type Command = Static<(typeof fromTablet)[keyof typeof fromTablet]>;
type Room = Display;
/** Messages communs à toutes les tablettes. */
type Common = { t: 'pong' } | ErrorMessage | Narration | Claims;

/** Ce qui distingue une tablette d'une autre : adresses et contrat reçu. */
export interface TabletEdition<R extends Room, T extends { t: string }, Extra extends object> {
  /** Adresse de la page une fois la table ouverte. */
  readonly route: string;
  readonly home: string;
  readonly socket: string;
  readonly storageKey: string;
  readonly contract: Contract<Common | R | T>;
  readonly texts: SetupTexts;
  /** Commande d'ouverture, ou null quand cette page ne peut pas créer de table. */
  opening(config: GameSetup): Command | Extra | null;
  /** Message affiché à la place des réglages, ou null. */
  readonly closed: () => string | null;
  /** Vrai si la page vient d'être ouverte pour créer une table : elle ne reprend pas la précédente. */
  readonly fresh: () => boolean;
  /** Table contenue dans un message propre à l'édition. */
  table(message: T, send: (command: Extra) => boolean): TabletTable;
  opened(): void;
  left(): void;
}

const REFUSED = ['NO_GAME', 'NOT_DISPLAY'];
/** Délai, en millisecondes, avant qu'une nouvelle étape puisse être passée à son tour par le MJ. */
const STEP_GUARD = 700;

export function startTablet<R extends Room, T extends { t: string }, Extra extends object>(
  edition: TabletEdition<R, T, Extra>,
): void {
  const root = $('#stage');
  const backdrop = document.createElement('div');
  backdrop.id = 'decor';
  document.body.prepend(backdrop);
  const decor = new Decor(backdrop);
  const store = storage('sessionStorage');
  const keyOf = (code: string) => `lg.key.${code}`;
  const narrator = new Narrator();
  const mixer = $<HTMLDialogElement>('#mixer');
  /** Il se tait avec un MJ humain, ou dès que la table n'est plus sous les yeux. */
  const chaos = new Chaos(
    () => (table && !table.human && !table.paused && !isMuted() && !mixer.open && !document.hidden ? VOICE : null),
    () => { $('#mix').hidden = false; });
  for (const choice of $$<HTMLInputElement>('[name=chaos]', mixer)) {
    choice.onchange = () => setChaosLevel(LEVELS.find((name) => name === choice.value)!);
  }
  $('#mix').onclick = () => {
    for (const choice of $$<HTMLInputElement>('[name=chaos]', mixer)) choice.checked = choice.value === chaosLevel();
    chaos.stop();
    mixer.showModal();
  };
  mixer.onclose = () => chaos.resume();
  let room: R | null = null;
  let table: TabletTable | null = null;
  let endsAt = 0;
  let startedAt = 0;
  let resuming = false;
  let steppedAt = 0;

  const link = new Link<Common | R | T, Command | Extra>(edition.socket, edition.contract, {
    open() {
      status('Connecté', true);
      resume();
    },
    message: receive,
    lost(superseded) {
      const wasNight = table?.phase === 'NIGHT';
      forgetTable();
      setup.settle();
      if (superseded) root.textContent = 'Tablette reprise dans un autre onglet.';
      else if (wasNight) root.textContent = 'Reconnexion de la tablette…';
      status(superseded ? 'Déconnecté' : 'Reconnexion…', false);
    },
    unreadable: () => toast('Cette page n’est plus à jour. Rechargez-la.', 0),
  });
  const send = (command: Command | Extra): boolean => {
    const sent = link.send(command);
    if (!sent) toast('Reconnexion en cours…');
    return sent;
  };
  function advance(next: TabletTable): void {
    if (performance.now() < steppedAt + STEP_GUARD) return;
    if (next.phase === 'VOTE' && !confirm(next.ballot === 'decision'
      ? 'Clore sans décision du maire ? Personne ne sera éliminé.' : 'Clore le scrutin avec les bulletins reçus ?')) return;
    send({ t: 'advance', turn: next.turn, stage: next.phase === 'NIGHT' ? next.panel.stage : null });
  }
  /** Un double appui ne franchit qu'une étape : le bouton suivant apparaît sous le même doigt. */
  function holdAdvance(): void {
    const button = root.querySelector<HTMLButtonElement>('#advance');
    const wait = steppedAt + STEP_GUARD - performance.now();
    if (!button || wait <= 0) return;
    button.disabled = true;
    setTimeout(() => { button.disabled = false; }, wait);
  }
  const lobby = new LobbyView(root, send);
  const night = new NightView(send, () => { if (table) advance(table); });
  const setup = new SetupView(root, edition.texts, (config) => {
    unlock();
    const command = edition.opening(config);
    return command !== null && send(command);
  }, (villagers, wolves) => decor.show('village', { lit: villagers, eyes: wolves }));

  function status(text: string, online: boolean): void {
    $('#status').textContent = text;
    $('#status').className = online ? 'online' : '';
  }

  function forgetTable(): void {
    edition.left();
    showClaims([]);
    night.reset();
    lobby.close();
    narrator.stop();
    chaos.leave();
    stopAmbience();
    table = null;
  }

  function showHome(): void {
    forgetTable();
    room = null;
    store.remove(edition.storageKey);
    history.replaceState(null, '', edition.home);
    $('#leave').hidden = true;
    $('#have-code').hidden = false;
    document.body.classList.remove('in-night', 'in-village');
    showSetup();
  }

  function showSetup(): void {
    const closed = edition.closed();
    if (closed) { root.textContent = closed; decor.show('village'); }
    else setup.draw();
  }

  /** Reprend la table de cet onglet. Sans sa clé, le serveur ne peut que refuser : on ne lui demande rien. */
  function resume(): void {
    if (edition.fresh()) return;
    const code = new URLSearchParams(location.search).get('table') ?? store.get(edition.storageKey);
    if (!code) return;
    const tabletKey = store.get(keyOf(code));
    if (!tabletKey) {
      toast('Réouverture réservée à la tablette d’origine.');
      return showHome();
    }
    resuming = link.send({ t: 'watch', v: PROTOCOL, code, tabletKey });
  }

  function receive(message: Common | R | T): void {
    switch (message.t) {
      case 'pong': return;
      case 'narration': return narrate(message as Narration);
      case 'claims': return showClaims((message as Claims).seats);
      case 'error': return refused(message as ErrorMessage);
      case 'display':
        resuming = false;
        room = message as R;
        store.set(edition.storageKey, room.code);
        store.set(keyOf(room.code), room.tabletKey);
        history.replaceState(null, '', `${edition.route}?table=${room.code}`);
        return edition.opened();
      default:
        if (room) render(edition.table(message as T, send), room);
    }
  }

  /** Un téléphone demande une place déjà prise. Visible à toutes les étapes, même la nuit. */
  function showClaims(seats: Claims['seats']): void {
    const bar = $('#claims');
    bar.hidden = !seats.length;
    draw(bar, html`${seats.map(({ name, claim }, i) => html`<p><span><b>${name}</b> revient sur un autre téléphone, demande n° ${claim}.</span>
      <button class="quiet" data-admit="${i}">Accepter</button><button class="quiet" data-refuse="${i}">Refuser</button></p>`)}`);
    for (const button of $$('button', bar)) {
      const { admit, refuse } = button.dataset;
      const { id, claim } = seats[Number(admit ?? refuse)]!;
      button.onclick = () => send({ t: 'admit', id, claim, accept: admit !== undefined });
    }
  }

  function refused({ code, message }: ErrorMessage): void {
    const badLink = resuming && code === 'BAD_MESSAGE';
    resuming = false;
    setup.settle();
    lobby.refused();
    if (REFUSED.includes(code) || badLink) showHome();
    else if (table?.phase === 'NIGHT') {
      night.reset();
      night.draw(root, table);
      countdown();
    }
    toast(badLink ? 'Lien de table invalide.' : message, code === 'BAD_VERSION' ? 0 : undefined);
  }

  function narrate(message: Narration): void {
    if (table?.turn !== message.turn || table.paused || isMuted()) return;
    chaos.yield();
    void narrator.play(message, {
      finished: () => {
        if (calling()) send({ t: 'night_input', turn: message.turn, kind: 'spoken' });
        chaos.free(message.turn, table?.seconds == null ? null : (endsAt - Date.now()) / 1000);
      },
      unavailable: () => toast('Audio indisponible. Suivez les indications à l’écran.'),
    });
  }

  const calling = () => table?.phase === 'NIGHT' && table.panel.stage === 'calling';

  const narration = (turn: number) => send({ t: 'narrate', turn });

  /** Demande l'annonce de l'étape. Son coupé, l'appel est considéré comme entendu. */
  function announce(): void {
    if (!table || table.human || table.phase === 'LOBBY' || table.paused) return;
    if (table.phase === 'NIGHT' && !['calling', 'rest'].includes(table.panel.stage)) return;
    const { turn } = table;
    if (!isMuted()) narration(turn);
    else if (calling()) send({ t: 'night_input', turn, kind: 'spoken' });
  }

  /** Le soir tombe à mesure que le débat dure. */
  const scenery = (shown: TabletTable) => decor.show(...momentOf(shown, (Date.now() - startedAt) / 1000));

  function countdown(): void {
    if (table?.phase === 'DEBATE') scenery(table);
    const remaining = root.querySelector('#remaining');
    if (!remaining) return;
    if (table?.seconds === null) { remaining.textContent = ''; return; }
    const seconds = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    remaining.textContent = calling() ? '' : `${seconds} s`;
    // Un choix ou une carte ne reste jamais à l'écran après son délai, même si le serveur tarde.
    if (!seconds && table?.phase === 'NIGHT' && ['vision', 'acting'].includes(table.panel.stage)) root.replaceChildren();
  }

  function render(next: TabletTable, room: R): void {
    const changed = next.turn !== table?.turn || next.paused !== table.paused;
    if (changed || (next.phase === 'NIGHT' && table?.phase === 'NIGHT' && next.panel.stage !== table.panel.stage)) steppedAt = performance.now();
    table = next;
    root.toggleAttribute('data-same', !changed);
    endsAt = Date.now() + (next.seconds ?? 0) * 1000;
    if (changed) {
      startedAt = Date.now();
      window.scrollTo(0, 0);
      $('#toast').hidden = true;
    }
    $('#leave').hidden = false;
    $('#have-code').hidden = true;
    scenery(next);
    const dark = next.phase === 'NIGHT' || next.phase === 'BOND';
    document.body.classList.toggle('in-night', dark);
    document.body.classList.toggle('in-village', !dark);
    if (next.phase === 'NIGHT') {
      if (document.hidden) root.replaceChildren();
      else night.draw(root, next);
    } else {
      night.reset();
      if (next.phase === 'LOBBY') lobby.draw(next, room);
      else {
        lobby.close();
        // Un bulletin reçu redessine l'écran : celui qui lit l'histoire garde sa ligne.
        const lists = ['.recap', '.chronicle ol'].map((list) => [list, changed ? 0 : root.querySelector(list)?.scrollTop ?? 0] as const);
        draw(root, day(next));
        for (const [list, top] of lists) root.querySelector(list)?.scrollTo(0, top);
      }
      const again = root.querySelector<HTMLElement>('#again');
      const voice = root.querySelector<HTMLElement>('#test-voice, #repeat');
      const nextButton = root.querySelector<HTMLElement>('#advance');
      if (nextButton) nextButton.onclick = () => advance(next);
      if (again) again.onclick = leave;
      if (voice) voice.onclick = () => {
        sound(true);
        chaos.replayed(next.turn);
        narration(next.turn);
      };
    }
    holdAdvance();
    countdown();
    if (changed) {
      narrator.stop();
      if (mixer.open) mixer.close();
      scene();
    }
    chaos.moment(next);
    if (changed && !next.paused) announce();
  }

  function scene(): void {
    if (!table || table.paused) return stopAmbience();
    if (table.phase === 'NIGHT' || table.phase === 'BOND') playAmbience('night');
    else if (['REPORT', 'DEBATE', 'VOTE', 'TIE', 'HUNTER'].includes(table.phase)) playAmbience('day');
    else stopAmbience();
  }

  function leave(): void {
    store.remove(edition.storageKey);
    location.assign(edition.home);
  }

  function sound(on: boolean): void {
    unlock();
    setMuted(!on);
    soundLabel();
  }
  function soundLabel(): void {
    const button = $('#sound');
    draw(button, html`${icon(isMuted() ? 'muted' : 'sound')}<span>Son ${isMuted() ? 'coupé' : 'activé'}</span>`);
    button.setAttribute('aria-label', isMuted() ? 'Activer le son' : 'Couper le son');
  }

  $('#sound').onclick = () => {
    sound(isMuted());
    if (isMuted()) {
      narrator.stop();
      chaos.stop();
    } else if (table) {
      chaos.soundBack();
      announce();
      if (table.phase === 'LOBBY') chaos.resume();
    } else bell();
  };
  $('#leave').onclick = () => {
    if (room && confirm(`Revenir à l’accueil ? Pour retrouver cette table dans cet onglet, ouvrez ${edition.route}?table=${room.code}.`)) leave();
  };
  // Selon sa version, iOS autorise le son au contact ou seulement au relâchement du doigt.
  for (const gesture of ['pointerdown', 'click']) document.addEventListener(gesture, unlock, { once: true });
  // Un écran caché ne garde rien de la nuit en mémoire visuelle.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) chaos.hidden();
    else chaos.shown();
    if (table?.phase !== 'NIGHT') return;
    root.replaceChildren();
    if (document.hidden || (table.seconds !== null && Date.now() >= endsAt)) return;
    night.draw(root, table);
    countdown();
  });
  setInterval(countdown, 250);

  stayAwake();
  soundLabel();
  // Décors et cartes arrivent d'avance : aucun chargement ne trahit ensuite un appel ou une carte.
  preloadDecor();
  preloadCards();
  showSetup();
  link.connect();
}
