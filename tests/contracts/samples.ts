import type { Static, TSchema } from '../../src/shared/schema.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';
import * as channels from '../../src/channels.ts';

const id = 'AbCdEf12345';
const other = 'ZyXwVu98765';
const token = 'T'.repeat(32);
const config = {
  expected: 5, wolves: 1, roles: ['cupidon', 'voyante'], tie: 'runoff', human: false, electMayor: false, sleepwalking: false, phones: false,
} as const;
const base = {
  mayor: null, ballot: 'verdict', t: 'table', code: 'ABCD', expected: 5, wolves: 1, roles: ['voyante'], turn: 4, night: 1, title: 'Titre', text: 'Texte', paused: false,
  seconds: 12, players: [{ id, name: 'Ana', alive: true, online: true, muted: false, voteless: false }], history: [{ text: 'Aube 1 · Aucune élimination.', details: ['La meute n’a attaqué personne.'] }],
  tie: 'runoff', human: false, electMayor: false, sleepwalking: false,
} as const;
const table = { ...base, players: [...base.players], history: base.history.map(({ text, details }) => ({ text, details: [...details] })), roles: [...base.roles] };
const revealed = [{ id: other, role: 'villageois' as const }];
const vote = { ...table, revealed, phase: 'VOTE' as const, received: 2 };
const days = [
  { ...table, revealed, phase: 'LOBBY' as const }, { ...table, revealed, phase: 'HUNTER' as const }, { ...table, revealed, phase: 'TIE' as const },
  { ...table, revealed, phase: 'CARDS' as const, ready: 1 },
  { ...table, revealed, phase: 'BOND' as const }, { ...table, revealed, phase: 'REPORT' as const }, { ...table, revealed, phase: 'DEBATE' as const, ready: 3 },
  vote,
  { ...table, revealed, phase: 'ENDED' as const, winner: 'draw' as const },
];
const panels = [
  ...(['rest', 'calling', 'waiting', 'covered'] as const).map((stage) => ({ stage })),
  { stage: 'vision' as const, wolf: true },
  { stage: 'vision' as const, name: 'Ana', role: 'loup-garou' as const },
  ...(['cupidon', 'voyante', 'renard', 'enfant-sauvage', 'salvateur', 'loup-blanc'] as const).map((kind) => ({ stage: 'acting' as const, kind, targets: [id] })),
  { stage: 'acting' as const, kind: 'loups' as const, targets: [id], runoff: true, choice: id, pack: [{ name: 'Ben', choice: 'Ana' }, { name: 'Zoé', choice: null }] },
  { stage: 'acting' as const, kind: 'chien-loup' as const, targets: [] },
  { stage: 'acting' as const, kind: 'voleur' as const, targets: [], cards: ['loup-garou' as const, 'villageois' as const], must: false },
  { stage: 'acting' as const, kind: 'sorciere' as const, targets: [], victim: null, life: false, death: true },
];
const actions = [
  { kind: 'ready' as const },
  { kind: 'debate' as const, ready: true },
  { kind: 'vote' as const, targets: [other], choice: null, passed: true },
  { kind: 'hunter' as const, targets: [other] },
];

const calls = (['answered', 'silent', 'called', 'waiting'] as const).map((status, i) => ({ kind: (['cupidon', 'voyante', 'loups', 'sorciere'] as const)[i]!, status }));

const of = <S extends TSchema>(schema: S, ...samples: Static<S>[]) => ({ schema, samples });

/** Au moins un exemple par étape, commande et écran. contracts.test.ts vérifie qu'il n'en manque pas. */
export const samples = {
  Ping: of(channels.fromTablet.Ping, { t: 'ping' }),
  Create: of(channels.fromTablet.Create, { t: 'create', v: PROTOCOL, config: { ...config, roles: [...config.roles] } }),
  Watch: of(channels.fromTablet.Watch, { t: 'watch', v: PROTOCOL, code: 'ABCD', tabletKey: token }),
  Admit: of(channels.fromTablet.Admit, { t: 'admit', id, claim: 7, accept: true }),
  Compose: of(channels.fromTablet.Compose, { t: 'compose', expected: 6, wolves: 1, roles: ['voyante'] }),
  Remove: of(channels.fromTablet.Remove, { t: 'remove', id }),
  Advance: of(channels.fromTablet.Advance, { t: 'advance', turn: 3, stage: null }),
  Narrate: of(channels.fromTablet.Narrate, { t: 'narrate', turn: 3 }),
  NightInput: of(channels.fromTablet.NightInput,
    ...(['spoken', 'wake', 'hide'] as const).map((kind) => ({ t: 'night_input' as const, turn: 3, kind })),
    { t: 'night_input', turn: 3, kind: 'cupidon', target: id, second: other },
    ...(['voyante', 'enfant-sauvage', 'salvateur', 'loups'] as const).map((kind) => ({ t: 'night_input' as const, turn: 3, kind, target: id })),
    ...(['village', 'loups'] as const).map((camp) => ({ t: 'night_input' as const, turn: 3, kind: 'chien-loup' as const, camp })),
    ...([0, 1, null] as const).map((card) => ({ t: 'night_input' as const, turn: 3, kind: 'voleur' as const, card })),
    { t: 'night_input', turn: 3, kind: 'loup-blanc', target: null },
    { t: 'night_input', turn: 3, kind: 'renard', targets: [] },
    { t: 'night_input', turn: 3, kind: 'renard', targets: [id, other, 'Troisieme01'] },
    { t: 'night_input', turn: 3, kind: 'sorciere', save: false, target: null }),
  Join: of(channels.fromPlayer.Join,
    { t: 'join', v: PROTOCOL, code: 'ABCD', name: 'Ana' },
    { t: 'join', v: PROTOCOL, code: 'ABCD', token }),
  Act: of(channels.fromPlayer.Act,
    { t: 'act', turn: 3, kind: 'ready' },
    { t: 'act', turn: 3, kind: 'wait' },
    { t: 'act', turn: 3, kind: 'pass' },
    { t: 'act', turn: 3, kind: 'vote', target: id },
    { t: 'act', turn: 3, kind: 'hunter', target: id }),
  Say: of(channels.fromPlayer.Say, { t: 'say', spoken: 'Yona' }),
  Pong: of(channels.toTablet.Pong, { t: 'pong' }),
  ErrorMessage: of(channels.toTablet.ErrorMessage, { t: 'error', code: 'STALE', message: 'Étape terminée.' }),
  Display: of(channels.toTablet.Display, {
    t: 'display', code: 'ABCD', tabletKey: token,
    joinUrl: 'https://example.test/join?code=ABCD', qr: 'data:image/png;base64,AAAA',
  }),
  Claims: of(channels.toTablet.Claims, { t: 'claims', seats: [{ id, claim: 7, name: 'Ana' }] }),
  TabletTable: of(channels.toTablet.TabletTable,
    ...days.map((day) => ({ ...day, next: null })),
    { ...table, phase: 'REPORT', next: 'night', revealed: [] },
    ...panels.map((panel) => ({ ...table, phase: 'NIGHT' as const, panel }))),
  Narration: of(channels.toTablet.Narration,
    { t: 'narration', turn: 3, clips: ['data:audio/mp4;base64,AAAA'] }),
  Joined: of(channels.toPlayer.Joined, { t: 'joined', code: 'ABCD', id, token, name: 'Ana' }),
  Claiming: of(channels.toPlayer.Claiming, { t: 'claiming', claim: 427 }),
  NameTake: of(channels.toPlayer.NameTake,
    { t: 'name_take', spoken: 'Yona', clip: 'data:audio/mp4;base64,AAAA' }, { t: 'name_take', spoken: 'Yona', clip: null }),
  Personal: of(channels.toPlayer.Personal,
    { t: 'personal', table: { phase: 'NIGHT', night: 1, turn: 8, calls } },
    ...panels.map((panel) => ({ t: 'personal' as const, table: { phase: 'NIGHT' as const, night: 1, turn: 8, calls, title: 'La meute', players: [...base.players], panel } })),
    ...days.map((day) => ({
      t: 'personal' as const, table: day, role: 'voyante' as const, action: null, partner: 'Ben', model: null, turned: false, pending: true, notes: [],
    })),
    ...actions.map((action) => ({
      t: 'personal' as const, table: vote, role: 'enfant-sauvage' as const, action, partner: null, model: 'Ben', turned: true, pending: false, notes: ['Ta meute : Ben.'],
    }))),
};
