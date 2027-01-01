import { type Static, type TProperties, Type, count, nullable, strict, text } from '../shared/schema.ts';
import { PlayerId, PlayerName, RoomCode, Turn } from '../shared/protocol.ts';
import {
  CALL_STATUSES, CAMPS, LIMITS, NEXT_STEPS, STAGES, NIGHT_CHOICES, ROLES, SPECIAL_ROLES, TIE_RULES, WINNERS,
} from './game.model.ts';

const Players = count(LIMITS.maxPlayers);
const Night = count(1_000_000);
/** Une table oubliée rejoue des nuits sans fin : seuls les derniers événements sont envoyés. */
export const MAX_HISTORY = 300;
export const MAX_NOTES = 40;
/** Un moment de la partie. `details` : qui a voté contre qui, ou ce que les rôles ont fait. Les noms de la nuit n'y viennent qu'à la fin. */
const Episode = strict({ text: text(4000), details: Type.Array(text(400), { maxItems: LIMITS.maxPlayers }) });
const Targets = Type.Array(PlayerId, { maxItems: LIMITS.maxPlayers });
export const RoleName = Type.Enum([...ROLES]);

// ---- Serveur vers clients

const Seat = strict({ id: PlayerId, name: PlayerName, alive: Type.Boolean(), online: Type.Boolean(), muted: Type.Boolean(), voteless: Type.Boolean() });

const table = {
  t: Type.Literal('table'),
  code: RoomCode,
  expected: Players,
  /** Cartes en jeu, connues de tous : le reste du paquet est fait de villageois. */
  wolves: Players,
  roles: Type.Array(Type.Enum([...SPECIAL_ROLES]), { maxItems: SPECIAL_ROLES.length }),
  turn: Turn,
  night: Night,
  title: text(80),
  text: text(4000),
  paused: Type.Boolean(),
  seconds: nullable(count(3600)),
  players: Type.Array(Seat, { maxItems: LIMITS.maxPlayers }),
  history: Type.Array(Episode, { maxItems: MAX_HISTORY }),
  human: Type.Boolean(), electMayor: Type.Boolean(), mayor: nullable(PlayerId),
  ballot: Type.Enum(['election', 'verdict', 'decision']),
  tie: Type.Enum([...TIE_RULES]),
  sleepwalking: Type.Boolean(),
};

/** Une variante par groupe d'étapes de jour, avec les champs propres à l'audience. */
const dayTables = <P extends TProperties>(audience: P) => [
  strict({ ...table, ...audience, phase: Type.Enum(['LOBBY', 'BOND', 'REPORT', 'HUNTER', 'TIE']) }),
  /** `ready` : cartes lues à la distribution, personnes prêtes à voter pendant le débat. */
  strict({ ...table, ...audience, phase: Type.Enum(['CARDS', 'DEBATE']), ready: Players }),
  strict({ ...table, ...audience, phase: Type.Literal('VOTE'), received: Players }),
  strict({ ...table, ...audience, phase: Type.Literal('ENDED'), winner: Type.Enum([...WINNERS]) }),
] as const;

const Revealed = strict({ id: PlayerId, role: RoleName });
/** Cartes des morts : tout le village les voit, sur chaque écran. */
const revealed = Type.Array(Revealed, { maxItems: LIMITS.maxPlayers });

/** Étapes de jour. Aucun rôle d'une personne en vie, aucun choix : c'est la vue commune à tous les écrans. */
export const PublicTable = Type.Union([...dayTables({ revealed })]);
export type PublicTable = Static<typeof PublicTable>;

export const NightPanel = Type.Union([
  strict({ stage: Type.Enum(['rest', 'calling', 'waiting', 'covered']) }),
  strict({ stage: Type.Literal('vision'), name: PlayerName, role: RoleName }),
  /** Flair du Renard : au moins un loup dans le groupe, sans dire combien ni qui. */
  strict({ stage: Type.Literal('vision'), wolf: Type.Boolean() }),
  strict({
    stage: Type.Literal('acting'),
    kind: Type.Enum(['cupidon', 'voyante', 'renard', 'enfant-sauvage', 'salvateur', 'loup-blanc']),
    targets: Targets,
  }),
  /**
   * Meute. Sur son téléphone, chaque loup voit les votes des autres et peut changer le sien jusqu'au dernier.
   * Sur la tablette, un seul confirme : ni vote ni nom.
   */
  strict({
    stage: Type.Literal('acting'), kind: Type.Literal('loups'), targets: Targets,
    runoff: Type.Boolean(),
    choice: nullable(PlayerId),
    pack: Type.Array(strict({ name: PlayerName, choice: nullable(PlayerName) }), { maxItems: LIMITS.maxPlayers }),
  }),
  /** Deux réponses possibles, et personne à désigner. */
  strict({ stage: Type.Literal('acting'), kind: Type.Literal('chien-loup'), targets: Type.Array(PlayerId, { maxItems: 0 }) }),
  /** Cartes écartées. `must` : le Voleur doit prendre un loup. */
  strict({
    stage: Type.Literal('acting'), kind: Type.Literal('voleur'), targets: Type.Array(PlayerId, { maxItems: 0 }),
    cards: Type.Array(RoleName, { minItems: 2, maxItems: 2 }), must: Type.Boolean(),
  }),
  strict({
    stage: Type.Literal('acting'),
    kind: Type.Literal('sorciere'),
    targets: Targets,
    victim: nullable(PlayerName),
    life: Type.Boolean(),
    death: Type.Boolean(),
  }),
]);
export type NightPanel = Static<typeof NightPanel>;

/** Bouton du jour. Les téléphones ne le reçoivent pas : seule la tablette fait avancer le village. */
const next = nullable(Type.Enum([...NEXT_STEPS]));

/** Écran commun. */
export const TabletTable = Type.Union([
  ...dayTables({ next, revealed }),
  strict({ ...table, phase: Type.Literal('NIGHT'), panel: NightPanel }),
]);
export type TabletTable = Static<typeof TabletTable>;

export const PlayerAction = Type.Union([
  strict({ kind: Type.Literal('ready') }),
  /** Débat : cette personne peut dire qu'elle est prête à voter, puis changer d'avis. */
  strict({ kind: Type.Literal('debate'), ready: Type.Boolean() }),
  /** `passed` : la personne a répondu sans désigner personne. */
  strict({ kind: Type.Literal('vote'), targets: Targets, choice: nullable(PlayerId), passed: Type.Boolean() }),
  strict({ kind: Type.Literal('hunter'), targets: Targets }),
]);
export type PlayerAction = Static<typeof PlayerAction>;

/** Ce que le jeu a changé ou lié à la carte de cette personne, lisible sur son seul téléphone. */
export const ties = {
  partner: nullable(PlayerName),
  /** Modèle choisi par l'Enfant sauvage. */
  model: nullable(PlayerName),
  /** Cette personne chasse avec la meute alors que sa carte n'est pas un Loup-garou. */
  turned: Type.Boolean(),
  /** Le but inscrit sur sa carte peut encore être atteint, avant de changer : l'Ange du premier tour. */
  pending: Type.Boolean(),
  /** Où en est son pouvoir : ce qui reste, ce que cette personne a appris, ce qui l'attend. */
  notes: Type.Array(text(400), { maxItems: MAX_NOTES }),
};

/** État des appels de la nuit, sans nom ni choix. */
const calls = Type.Array(strict({ kind: Type.Enum([...NIGHT_CHOICES]), status: Type.Enum([...CALL_STATUSES]) }), { maxItems: NIGHT_CHOICES.length });
export type NightCalls = Static<typeof calls>;

/** Téléphone. La nuit, tout le monde reçoit le même suivi. Si elle se joue au téléphone, la personne appelée reçoit aussi sa question. */
export const Personal = Type.Union([
  strict({
    t: Type.Literal('personal'),
    table: strict({ phase: Type.Literal('NIGHT'), night: Night, turn: Turn, calls }),
  }),
  strict({
    t: Type.Literal('personal'),
    table: strict({ phase: Type.Literal('NIGHT'), night: Night, turn: Turn, calls, title: table.title, players: table.players, panel: NightPanel }),
  }),
  strict({
    t: Type.Literal('personal'),
    table: PublicTable,
    role: nullable(RoleName),
    action: nullable(PlayerAction),
    ...ties,
  }),
]);
export type Personal = Static<typeof Personal>;

// ---- Clients vers serveur

const act = { t: Type.Literal('act'), turn: Turn };
export const Advance = strict({ t: Type.Literal('advance'), turn: Turn, stage: nullable(Type.Enum([...STAGES])) });
export const Act = Type.Union([
  /** `ready` : carte lue, ou prêt à voter. `wait` : plus prêt à voter. */
  strict({ ...act, kind: Type.Enum(['ready', 'wait', 'pass']) }),
  strict({ ...act, kind: Type.Enum(['vote', 'hunter']), target: PlayerId }),
]);
export type Act = Static<typeof Act>;

const night = { t: Type.Literal('night_input'), turn: Turn };
export const NightInput = Type.Union([
  strict({ ...night, kind: Type.Enum(['spoken', 'wake', 'hide']) }),
  strict({ ...night, kind: Type.Literal('cupidon'), target: PlayerId, second: PlayerId }),
  strict({ ...night, kind: Type.Enum(['voyante', 'enfant-sauvage', 'salvateur', 'loups']), target: PlayerId }),
  strict({ ...night, kind: Type.Literal('chien-loup'), camp: Type.Enum([...CAMPS]) }),
  /** Rang de la carte prise, ou aucune. Deux cartes écartées peuvent être identiques. */
  strict({ ...night, kind: Type.Literal('voleur'), card: nullable(Type.Enum([0, 1])) }),
  strict({ ...night, kind: Type.Literal('loup-blanc'), target: nullable(PlayerId) }),
  /** Trois personnes, ou aucune pour passer. */
  strict({ ...night, kind: Type.Literal('renard'), targets: Type.Array(PlayerId, { maxItems: 3, uniqueItems: true }) }),
  strict({ ...night, kind: Type.Literal('sorciere'), save: Type.Boolean(), target: nullable(PlayerId) }),
]);
export type NightInput = Static<typeof NightInput>;

export type NightChoiceInput = Extract<NightInput, { kind: (typeof NIGHT_CHOICES)[number] }>;
