import './player.css';
import { PlayerChannel, type fromPlayer } from '../../src/channels.ts';
import type { Personal } from '../../src/game/game.messages.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';
import type { Static } from '../../src/shared/schema.ts';
import type { ErrorMessage } from '../../src/transport/transport.messages.ts';
import { Decor } from '../decor/decor.ts';
import { ENDINGS } from '../decor/moments.ts';
import { VILLAGE_LIGHTS } from '../decor/scenes.ts';
import { BallotView, PASS } from '../game/ballot.view.ts';
import { BookletView } from '../game/booklet.view.ts';
import { preloadCards } from '../game/roles.ts';
import { contract } from '../shared/contract.ts';
import { $, toast } from '../shared/dom.ts';
import { Link } from '../shared/link.ts';
import { CardView } from './card.view.ts';
import { JoinView, cleanCode } from './join.view.ts';
import { NameView } from './name.view.ts';
import { seatStore } from './seat.store.ts';
import { VillageView } from './village.view.ts';

type Command = Static<(typeof fromPlayer)[keyof typeof fromPlayer]>;
type DayPersonal = Extract<Personal, { role: unknown }>;

const LOST_SEAT = ['BAD_TOKEN', 'NO_GAME', 'BAD_MESSAGE'];
const params = new URLSearchParams(location.search);

const join = { code: cleanCode(params.get('code')), askCode: false, joining: false, error: '' };
join.askCode = !join.code;
let wantedName: string | null = null;
let resuming = false;
let elsewhere = false;

let me: { id: string; name: string } | null = null;
let personal: Personal | null = null;
let opened = false;
let seen = false;
let pending = false;

const day = (): DayPersonal | null => (personal && 'role' in personal ? personal : null);
const action = () => day()?.action ?? null;

const link =
  new Link<Static<typeof PlayerChannel>, Command>('', contract(PlayerChannel), {
  open() {
    $('#net').hidden = true;
    introduce();
  },
  message: receive,
  lost(superseded) {
    pending = opened = false;
    spokenName.settle();
    card.hide();
    elsewhere = superseded;
    if (superseded) {
      personal = null;
      card.set(null);
    }
    $('#net').hidden = superseded;
    render();
  },
  unreadable: () => toast('Cette page n’est plus à jour. Recharge-la.', 0),
});
const card = new CardView(() => {
  seen = true;
  if (action()?.kind === 'ready') $<HTMLButtonElement>('#b-action').disabled = false;
});
const backdrop = document.createElement('div');
backdrop.id = 'decor';
document.body.prepend(backdrop);
const decor = new Decor(backdrop);
const village = new VillageView();
const booklet = new BookletView();
const spokenName = new NameView((spoken) => link.send({ t: 'say', spoken }));
const ballot = new BallotView((target) => {
  const kind = action()?.kind;
  const { turn } = personal!.table;
  if (kind === 'vote' && target === PASS) act({ t: 'act', turn, kind: 'pass' });
  else if (kind === 'vote' || kind === 'hunter') act({ t: 'act', turn, kind, target });
});
const joinView = new JoinView((name, code) => {
  if (join.joining) return;
  if (join.askCode) {
    join.code = code;
    if (!code) return refuse('Entre le code de la partie.', 'code');
    // Un rechargement garde la partie.
    params.set('code', code);
    history.replaceState(null, '', `/?${params}`);
  }
  if (!name) return refuse('Entre ton pseudo.', 'name');
  Object.assign(join, { joining: true, error: '' });
  wantedName = name;
  introduce();
  render();
});

function refuse(error: string, field: 'code' | 'name'): void {
  join.error = error;
  render();
  joinView.focus(field);
}

/** Reprise de la place gardée, sinon inscription demandée. Hors connexion, l'ouverture suivante s'en charge. */
function introduce(): void {
  const { code } = join;
  const saved = code ? seatStore.get(code) : null;
  if (saved) resuming = link.send({ t: 'join', v: PROTOCOL, code, token: saved.token });
  else if (code && wantedName) link.send({ t: 'join', v: PROTOCOL, code, name: wantedName });
}

function act(command: Extract<Command, { t: 'act' }>): void {
  if (pending || day()?.table.paused) return;
  pending = link.send(command);
  if (!pending) toast('Connexion perdue. Réessaie après reconnexion.', 3500);
  render();
}

function receive(message: Static<typeof PlayerChannel>): void {
  switch (message.t) {
    case 'pong': return;
    case 'error': refused(message); break;
    case 'joined':
      me = { id: message.id, name: message.name };
      seatStore.set(join.code, { token: message.token, name: message.name });
      Object.assign(join, { joining: false, error: '', askCode: false });
      wantedName = null;
      resuming = false;
      break;
    case 'name_take': spokenName.receive(message); break;
    case 'personal': update(message);
  }
  render();
}

function update(next: Personal): void {
  const previous = action()?.kind;
  const changed = personal?.table.turn !== next.table.turn;
  personal = next;
  if (changed) spokenName.settle();
  if (changed || day()?.table.paused) {
    opened = false;
    card.hide();
    $<HTMLDialogElement>('#roster').close();
    booklet.close();
  }
  if (changed || previous !== action()?.kind || pending) ballot.reset();
  pending = false;
  const table = day()?.table;
  // La nuit, le message ne contient pas la carte : elle quitte aussi la page.
  const { role = null, partner = null, model = null, turned = false } = day() ?? {};
  card.set(table && role ? {
    role, partner, model, turned, night: table.night, bonding: table.phase === 'BOND',
    muted: table.players.find((p) => p.id === me?.id)?.muted ?? false,
  } : null);
}

function refused({ code, message }: ErrorMessage): void {
  pending = false;
  spokenName.settle();
  if (resuming && LOST_SEAT.includes(code)) {
    seatStore.clear(join.code);
    me = personal = null;
    opened = seen = false;
    card.set(null);
    ballot.reset();
  }
  resuming = false;
  if (code === 'BAD_VERSION') return toast(message, 0);
  if (me) return toast(message, 3500);
  wantedName = null;
  Object.assign(join, { joining: false, error: message });
  if (code === 'NO_GAME' || code === 'BAD_MESSAGE') join.askCode = true;
}

const SECTIONS = ['#v-join', '#v-play', '#v-vote', '#top', '#dock'];
function show(view: string, ...visible: string[]): void {
  if (view !== document.body.dataset.view) {
    card.hide();
    window.scrollTo(0, 0);
  }
  document.body.dataset.view = view;
  for (const section of SECTIONS) $(section).hidden = !visible.includes(section);
}

function prompt(title: string, text: string): void {
  $('#p-title').textContent = title;
  $('#p-text').textContent = text;
}

/** La porte pendant la partie, le village avant et après. Rien ici ne dépend du rôle ni d'un choix. */
function scenery(): void {
  const table = me ? day()?.table : null;
  const outside = !table || ['LOBBY', 'ENDED'].includes(table.phase);
  document.body.classList.toggle('at-door', !outside);
  if (table?.phase === 'ENDED') decor.show(ENDINGS[table.winner]);
  else if (outside) decor.show('village', { lit: table ? Math.round(VILLAGE_LIGHTS * table.players.length / table.expected) : 0 });
}

/** Écrit chaque état une seule fois : masquer puis remontrer la carte la ferait lâcher sous le doigt. */
function stage({ card, slot, button, disabled = false }: { card: boolean; slot: boolean; button: string | null; disabled?: boolean }): void {
  $('#seal').hidden = $('#back').hidden = !card;
  $('#slot').hidden = !slot;
  const action = $<HTMLButtonElement>('#b-action');
  action.hidden = button === null;
  action.disabled = disabled;
  if (button !== null) action.textContent = button;
}

function render(): void {
  ballot.clear();
  scenery();
  if (elsewhere) {
    show('elsewhere', '#v-play');
    prompt('Partie ouverte ailleurs', 'Cet écran a été déconnecté.');
    stage({ card: false, slot: false, button: 'Reprendre ici' });
    return;
  }
  if (!me) {
    show('join', '#v-join');
    return joinView.draw(join);
  }
  if (!personal) {
    prompt('Retour au village', 'Connexion à la partie…');
    stage({ card: false, slot: false, button: null });
    return show('connecting', '#v-play');
  }
  const current = day();
  // La nuit, tous les téléphones montrent le même écran noir.
  if (!current) return show('night');

  const { table, role } = current;
  const todo = current.action;
  const { alive = false, muted = false, voteless = false } = table.players.find((p) => p.id === me!.id) ?? {};
  $('#top-name').textContent = (table.mayor === me.id ? 'Maire · ' : '') + me.name;
  $('#top-phase').textContent = table.phase === 'VOTE' ? 'Vote ouvert' : `Table ${join.code}`;
  village.draw(table, me.id);
  if (opened && !table.paused && todo && todo.kind !== 'ready') {
    show('vote', '#v-vote', '#top');
    return ballot.draw(todo, table.players, me.id, pending, table.ballot);
  }
  show(table.phase === 'LOBBY' ? 'wait' : alive ? 'card' : 'dead', '#v-play', '#top', '#dock');

  let { title, text } = table;
  let button: string | null = null;
  let disabled = pending;
  if (table.phase === 'LOBBY') {
    text = 'En attente des autres téléphones.';
    if (spokenName.ready) button = 'Écouter mon prénom';
  }
  if (table.phase === 'CARDS') {
    title = todo ? 'Ta carte secrète' : 'Carte confirmée';
    text = todo ? 'Garde le doigt sur le sceau pour la lire, puis relâche.' : 'Attends que chacun ait vu sa carte.';
  }
  if (!alive && table.phase !== 'ENDED') {
    title = 'Tu es hors jeu';
    text = 'Garde le silence et suis la partie.';
  }
  if (muted && table.phase === 'DEBATE') text = 'Ta marionnette est brisée : tu ne parles plus. Fais des gestes, puis vote.';
  if (voteless && table.phase === 'VOTE') text = 'Le village t’a retiré ton droit de vote. Tu peux encore débattre.';
  if (table.phase === 'BOND') text = 'Garde le doigt sur le sceau, à l’abri des regards. Ta carte te dira si Cupidon a pensé à toi.';
  if (table.paused) {
    title = 'En pause';
    text = 'Attendez la reconnexion des appareils absents.';
  } else if (todo) {
    if (todo.kind === 'ready') {
      button = 'J’ai lu ma carte';
      disabled ||= !seen;
    } else if (todo.kind === 'vote') {
      const answered = todo.choice !== null || todo.passed;
      button = answered ? 'Modifier mon vote' : 'Ouvrir mon bulletin';
      if (answered) text = 'Bulletin enregistré. Modifiable jusqu’à la clôture.';
    } else {
      title = 'À toi de jouer';
      text = 'Garde ton écran à l’abri des regards.';
      button = 'Ouvrir en privé';
    }
  }
  prompt(title, text);
  stage({ card: role !== null, slot: table.phase === 'LOBBY', button, disabled });
}

function closeBallot(): void {
  if (!opened) return;
  opened = false;
  render();
}

$('#b-action').onclick = () => {
  if (elsewhere) {
    elsewhere = false;
    link.reconnect();
    return render();
  }
  const todo = action();
  if (todo?.kind === 'ready') {
    if (seen) act({ t: 'act', turn: personal!.table.turn, kind: 'ready' });
  } else if (todo) {
    opened = true;
    render();
  } else if (day()?.table.phase === 'LOBBY') $<HTMLDialogElement>('#roster').showModal();
};
$('#b-peek').onclick = closeBallot;
window.addEventListener('blur', closeBallot);
document.addEventListener('visibilitychange', () => { if (document.hidden) closeBallot(); });

preloadCards();
render();
link.connect();
