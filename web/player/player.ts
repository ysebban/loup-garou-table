import './player.css';
import { PlayerChannel, type fromPlayer } from '../../src/channels.ts';
import type { Personal, PlayerAction } from '../../src/game/game.messages.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';
import type { Static } from '../../src/shared/schema.ts';
import type { ErrorMessage } from '../../src/transport/transport.messages.ts';
import { Decor } from '../decor/decor.ts';
import { ENDINGS } from '../decor/moments.ts';
import { VILLAGE_LIGHTS } from '../decor/scenes.ts';
import { type Ballot, BallotView, PASS } from '../game/ballot.view.ts';
import { NightView } from '../game/night.view.ts';
import { preloadCards } from '../game/roles.ts';
import { contract } from '../shared/contract.ts';
import { $, toast } from '../shared/dom.ts';
import { html, refresh } from '../shared/html.ts';
import { stayAwake } from '../shared/awake.ts';
import { Link } from '../shared/link.ts';
import { ROOT } from '../shared/root.ts';
import { drawCalls } from './calls.view.ts';
import { CardView } from './card.view.ts';
import { type JoinState, JoinView, cleanCode } from './join.view.ts';
import { NameView } from './name.view.ts';
import { type DayPersonal, promptOf } from './prompt.ts';
import { seatStore } from './seat.store.ts';
import { VillageView } from './village.view.ts';

type Command = Static<(typeof fromPlayer)[keyof typeof fromPlayer]>;

const LOST_SEAT = ['BAD_TOKEN', 'NO_GAME', 'BAD_MESSAGE'];
const params = new URLSearchParams(location.search);

/** Une coupure plus courte ne se signale pas : au réveil du téléphone, la page se reconnecte seule. */
const NOTICE_MS = 2500;
let notice: ReturnType<typeof setTimeout> | undefined;
function settle(): void {
  clearTimeout(notice);
  notice = undefined;
  $('#net').hidden = true;
}

const join: JoinState = { code: cleanCode(params.get('code')), askCode: false, joining: false, claim: null, error: '' };
join.askCode = !join.code;
let wantedName: string | null = null;
let resuming = false;
let elsewhere = false;

let me: { id: string; name: string } | null = null;
let personal: Personal | null = null;
let opened = false;
let pending = false;

const day = (): DayPersonal | null => (personal && 'role' in personal ? personal : null);
const action = () => day()?.action ?? null;
/** Demandes qui ouvrent une liste de noms. */
const asksName = (todo: PlayerAction): todo is Ballot => todo.kind === 'vote' || todo.kind === 'hunter';

const link =
  new Link<Static<typeof PlayerChannel>, Command>(ROOT, contract(PlayerChannel), {
  open() {
    settle();
    introduce();
  },
  message: receive,
  lost(superseded) {
    pending = opened = false;
    spokenName.settle();
    card.hide();
    // La carte donne ici le nom de l'amour : sans nouvelles de la table, elle resterait ouverte quand la nuit reprend.
    if (day()?.table.phase === 'BOND') card.set(null);
    // Une vision ou un choix ne doit pas rester visible hors connexion.
    night.reset();
    if (personal && 'panel' in personal.table) {
      const { night, turn, calls } = personal.table;
      personal = { t: 'personal', table: { phase: 'NIGHT', night, turn, calls } };
    }
    elsewhere = superseded;
    if (superseded) {
      personal = null;
      card.set(null);
    }
    if (superseded) settle();
    else notice ??= setTimeout(() => { $('#net').hidden = false; }, NOTICE_MS);
    render();
  },
  unreadable: () => toast('Cette page n’est plus à jour. Recharge-la.', 0),
});
// À la distribution, cacher sa carte dit à la table qu'on l'a lue.
const card = new CardView(() => {
  if (action()?.kind === 'ready') act({ t: 'act', turn: personal!.table.turn, kind: 'ready' });
});
const backdrop = document.createElement('div');
backdrop.id = 'decor';
document.body.prepend(backdrop);
const decor = new Decor(backdrop);
const village = new VillageView();
const spokenName = new NameView((spoken) => link.send({ t: 'say', spoken }));
const night = new NightView((input) => link.send(input));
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
    history.replaceState(null, '', `${ROOT}join?${params}`);
  }
  if (!name) return refuse('Entre ton pseudo.', 'name');
  Object.assign(join, { joining: true, claim: null, error: '' });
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
    case 'claiming': join.claim = message.claim; break;
    case 'joined':
      me = { id: message.id, name: message.name };
      seatStore.set(join.code, { token: message.token, name: message.name });
      Object.assign(join, { joining: false, claim: null, error: '', askCode: false });
      wantedName = null;
      resuming = false;
      break;
    case 'name_take': spokenName.receive(message); break;
    case 'personal': update(message);
  }
  render();
}

/** Fin annoncée de la reconnaissance. Une coupure peut mettre plus longtemps à se voir. */
let bondEnd: ReturnType<typeof setTimeout> | undefined;

function update(next: Personal): void {
  const previous = action()?.kind;
  const changed = personal?.table.turn !== next.table.turn;
  personal = next;
  if ('panel' in next.table) night.settle(next.table.panel);
  if (changed) spokenName.settle();
  if (changed || day()?.table.paused) {
    opened = false;
    card.hide();
    village.close();
  }
  if (changed || previous !== action()?.kind || pending) ballot.reset();
  pending = false;
  const table = day()?.table;
  // La nuit, le message ne contient pas la carte : elle quitte aussi la page.
  const { role = null, partner = null, model = null, turned = false, pending: unsettled = false, notes = [] } = day() ?? {};
  card.set(table && role ? {
    role, partner, model, turned, notes, night: table.night, bonding: table.phase === 'BOND', pending: unsettled,
    muted: table.players.find((p) => p.id === me?.id)?.muted ?? false,
  } : null);
  clearTimeout(bondEnd);
  if (table?.phase === 'BOND' && table.seconds !== null) bondEnd = setTimeout(() => { card.hide(); card.set(null); }, table.seconds * 1000);
}

function refused({ code, message }: ErrorMessage): void {
  pending = false;
  night.reset();
  spokenName.settle();
  if (code === 'REMOVED' || (resuming && LOST_SEAT.includes(code))) {
    seatStore.clear(join.code);
    me = personal = null;
    spokenName.reset();
    village.close();
    opened = false;
    card.set(null);
    ballot.reset();
  }
  resuming = false;
  if (code === 'BAD_VERSION') return toast(message, 0);
  if (me) return toast(message, 3500);
  wantedName = null;
  Object.assign(join, { joining: false, claim: null, error: message });
  if (code === 'NO_GAME' || code === 'BAD_MESSAGE') join.askCode = true;
}

const SECTIONS = ['#v-join', '#v-play', '#v-act', '#v-night', '#v-vote', '#top', '#dock'];
function show(view: string, ...visible: string[]): void {
  if (view !== document.body.dataset.view) {
    card.hide();
    window.scrollTo(0, 0);
  }
  document.body.dataset.view = view;
  for (const section of SECTIONS) $(section).hidden = !visible.includes(section);
}

function prompt(title: string, text: string, count = '', events: readonly string[] = [], recap: readonly string[] = []): void {
  $('#p-title').textContent = title;
  $('#p-text').textContent = text;
  $('#p-count').textContent = count;
  for (const [list, lines] of [['#p-events', events], ['#p-recap', recap]] as const) refresh($(list), html`${lines.map((line) => html`<li>${line}</li>`)}`);
}

/** La porte pendant la partie, le village avant et après. Rien ici ne dépend du rôle ni d'un choix. */
function scenery(): void {
  const table = me ? day()?.table : null;
  const outside = !table || ['LOBBY', 'ENDED'].includes(table.phase);
  document.body.classList.toggle('at-door', !outside);
  if (table?.phase === 'ENDED') decor.show(ENDINGS[table.winner]);
  else if (outside) decor.show('village', { lit: table ? Math.round(VILLAGE_LIGHTS * table.players.length / table.expected) : 0 });
}

/** Écrit chaque état une seule fois : masquer puis remontrer la carte ferait clignoter l'écran. */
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
  const called = personal && 'panel' in personal.table ? personal.table : null;
  if (!called) $('#v-act').replaceChildren();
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
  if (personal.table.phase === 'NIGHT') drawCalls(personal.table.calls);
  if (called) {
    // Une fois la réponse donnée, cette personne suit la nuit comme les autres.
    show('act', '#v-act', ...(called.panel.stage === 'covered' ? ['#v-night'] : []));
    return night.draw($('#v-act'), called);
  }
  // Sinon, la nuit, tous les téléphones montrent le même écran : le suivi des appels, sur fond noir.
  if (!current) return show('night', '#v-night');

  const { table, role } = current;
  const todo = current.action;
  const alive = table.players.find((p) => p.id === me!.id)?.alive ?? false;
  $('#top-name').textContent = (table.mayor === me.id ? 'Maire · ' : '') + me.name;
  $('#top-phase').textContent = table.phase === 'VOTE' ? 'Vote ouvert' : `Table ${join.code}`;
  village.draw(table, me.id);
  if (opened && !table.paused && todo && asksName(todo)) {
    show('vote', '#v-vote', '#top');
    return ballot.draw(todo, table.players, me.id, pending, table.ballot);
  }
  show(table.phase === 'LOBBY' ? 'wait' : alive ? 'card' : 'dead', '#v-play', '#top', '#dock');

  const { title, text, count, button, events, recap } = promptOf(current, me.id);
  const hear = table.phase === 'LOBBY' && spokenName.ready ? 'Écouter mon prénom' : null;
  prompt(title, text, count, events, recap);
  stage({ card: role !== null, slot: table.phase === 'LOBBY', button: button ?? hear, disabled: pending });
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
  if (todo?.kind === 'debate') act({ t: 'act', turn: personal!.table.turn, kind: todo.ready ? 'wait' : 'ready' });
  else if (todo && asksName(todo)) {
    opened = true;
    render();
  } else if (day()?.table.phase === 'LOBBY') village.open();
};
$('#b-peek').onclick = closeBallot;
// Un appui long ou double n'ouvre aucun menu du navigateur, sauf dans un champ.
document.addEventListener('contextmenu', (event) => { if (!(event.target as Element).closest('input')) event.preventDefault(); });
window.addEventListener('blur', closeBallot);
document.addEventListener('visibilitychange', () => { if (document.hidden) closeBallot(); });

preloadCards();
stayAwake();
render();
link.connect();
