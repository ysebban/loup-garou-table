import { type Static, type TProperties, Type, count, nullable, strict, text } from '../shared/schema.ts';
import { PlayerId, PlayerName, RoomCode, Turn } from '../shared/protocol.ts';
import {
  CAMPS, LIMITS, NEXT_STEPS, STAGES, NIGHT_CHOICES, ROLES, TIE_RULES, WINNERS,
} from './game.model.ts';

const Players = count(LIMITS.maxPlayers);
const Night = count(1_000_000);
/** Une table oubliée rejoue des nuits sans fin : seuls les derniers événements sont envoyés. */
export const MAX_HISTORY = 300;
const Targets = Type.Array(PlayerId, { maxItems: LIMITS.maxPlayers });
export const RoleName = Type.Enum([...ROLES]);

// ---- Serveur vers clients

const Seat = strict({ id: PlayerId, name: PlayerName, alive: Type.Boolean(), online: Type.Boolean(), muted: Type.Boolean(), voteless: Type.Boolean() });

const table = {
  t: Type.Literal('table'),
  code: RoomCode,
  expected: Players,
  turn: Turn,
  night: Night,
  title: text(80),
  text: text(4000),
  paused: Type.Boolean(),
  seconds: nullable(count(3600)),
  players: Type.Array(Seat, { maxItems: LIMITS.maxPlayers }),
  history: Type.Array(text(4000), { maxItems: MAX_HISTORY }),
  human: Type.Boolean(), electMayor: Type.Boolean(), mayor: nullable(PlayerId),
  ballot: Type.Enum(['election', 'verdict', 'decision']),
  tie: Type.Enum([...TIE_RULES]),
  sleepwalking: Type.Boolean(),
};

/** Une variante par groupe d'étapes de jour, avec les champs propres à l'audience. */
const dayTables = <P extends TProperties>(audience: P) => [
  strict({ ...table, ...audience, phase: Type.Enum(['LOBBY', 'BOND', 'REPORT', 'HUNTER', 'DEBATE', 'TIE']) }),
  strict({ ...table, ...audience, phase: Type.Literal('CARDS'), ready: Players }),
  strict({ ...table, ...audience, phase: Type.Literal('VOTE'), received: Players }),
  strict({ ...table, ...audience, phase: Type.Literal('ENDED'), winner: Type.Enum([...WINNERS]) }),
] as const;

/** Étapes de jour. Aucun rôle, aucun choix : c'est la vue commune à tous les écrans. */
export const PublicTable = Type.Union([...dayTables({ reveal: Type.Boolean() })]);
export type PublicTable = Static<typeof PublicTable>;

export const NightPanel = Type.Union([
  strict({ stage: Type.Enum(['rest', 'calling', 'waiting', 'covered']) }),
  strict({ stage: Type.Literal('vision'), name: PlayerName, role: RoleName }),
  /** Flair du Renard : au moins un loup dans le groupe, sans dire combien ni qui. */
  strict({ stage: Type.Literal('vision'), wolf: Type.Boolean() }),
  strict({
    stage: Type.Literal('acting'),
    kind: Type.Enum(['cupidon', 'voyante', 'renard', 'enfant-sauvage', 'salvateur', 'loups', 'loup-blanc']),
    targets: Targets,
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
const Revealed = strict({ id: PlayerId, role: RoleName });

/** Écran commun. Une carte ne peut y figurer que si la table a choisi de révéler les morts. */
export const TabletTable = Type.Union([
  ...dayTables({ next, reveal: Type.Literal(false), revealed: Type.Array(Revealed, { maxItems: 0 }) }),
  ...dayTables({ next, reveal: Type.Literal(true), revealed: Type.Array(Revealed, { maxItems: LIMITS.maxPlayers }) }),
  strict({ ...table, reveal: Type.Boolean(), phase: Type.Literal('NIGHT'), panel: NightPanel }),
]);
export type TabletTable = Static<typeof TabletTable>;

export const PlayerAction = Type.Union([
  strict({ kind: Type.Literal('ready') }),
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
};

/** Téléphone. La nuit, le message est le même pour tout le monde et ne dit rien. */
export const Personal = Type.Union([
  strict({
    t: Type.Literal('personal'),
    table: strict({ phase: Type.Literal('NIGHT'), night: Night, turn: Turn }),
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
  strict({ ...act, kind: Type.Enum(['ready', 'pass']) }),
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
