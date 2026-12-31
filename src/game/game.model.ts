import type { LineId } from '../narration/narration.lines.ts';

export const SPECIAL_ROLES = ['cupidon', 'voyante', 'salvateur', 'petite-fille', 'sorciere', 'chasseur', 'marionnettiste', 'renard', 'chevalier', 'idiot', 'chien-loup', 'enfant-sauvage', 'voleur', 'ange', 'loup-blanc'] as const;
export const ROLES = ['loup-garou', 'villageois', ...SPECIAL_ROLES] as const;
/** Cartes de loup, sans compter ceux qui rejoignent la meute en cours de partie. */
export const WOLF_ROLES: readonly string[] = ['loup-garou', 'loup-blanc'];
export const DAY_PHASES = ['LOBBY', 'CARDS', 'BOND', 'REPORT', 'HUNTER', 'DEBATE', 'VOTE', 'TIE', 'ENDED'] as const;
/** Appels qui attendent un choix sur la tablette. */
export const NIGHT_CHOICES = ['cupidon', 'voyante', 'salvateur', 'loups', 'sorciere', 'renard', 'chien-loup', 'enfant-sauvage', 'voleur', 'loup-blanc'] as const;
/** Déroulé complet de la nuit. À `bond`, tout le village ouvre les yeux et chacun regarde sa propre carte. */
export const NIGHT_ORDER = ['voleur', 'chien-loup', 'cupidon', 'voyante', 'renard', 'bond', 'enfant-sauvage', 'salvateur', 'loups', 'loup-blanc', 'sorciere'] as const;
export const STAGES = ['rest', 'calling', 'waiting', 'acting', 'vision', 'covered'] as const;
export const WINNERS = ['village', 'loups', 'amoureux', 'draw', 'ange', 'loup-blanc'] as const;
/** Camp choisi par le Chien-loup. */
export const CAMPS = ['village', 'loups'] as const;
export const TIE_RULES = ['runoff', 'none'] as const;
/** Étape qu'ouvre le bouton de la tablette, le jour. `continue` : la suite n'est pas encore annoncée. */
export const NEXT_STEPS = ['election', 'debate', 'verdict', 'runoff', 'close', 'night', 'continue'] as const;
export const LIMITS = { minPlayers: 3, maxPlayers: 30 } as const;

export type SpecialRole = (typeof SPECIAL_ROLES)[number];
export type Role = (typeof ROLES)[number];
export type DayPhase = (typeof DAY_PHASES)[number];
export type Phase = DayPhase | 'NIGHT';
export type NightChoice = (typeof NIGHT_CHOICES)[number];
export type NightStep = 'sleep' | (typeof NIGHT_ORDER)[number] | 'dawn';
/** Titre public de chaque étape de la nuit. La tablette s'en sert pour reconnaître l'appel en cours. */
export const NIGHT_TITLES = {
  sleep: 'Le village s’endort',
  voleur: 'Le Voleur',
  'chien-loup': 'Le Chien-loup',
  cupidon: 'Cupidon',
  voyante: 'La Voyante',
  renard: 'Le Renard',
  bond: 'Le village se rendort',
  'enfant-sauvage': 'L’Enfant sauvage',
  salvateur: 'Le Salvateur',
  loups: 'La meute',
  'loup-blanc': 'Le Loup blanc',
  sorciere: 'La Sorcière',
  dawn: 'Avant l’aube',
} as const satisfies Record<NightStep, string>;
/** Titre public de chaque bilan. */
export const REPORT_TITLES = {
  dawn: 'Aube', verdict: 'Verdict', shot: 'Tir du Chasseur', dusk: 'Crépuscule',
  tie: 'Égalité', blank: 'Aucune voix', mayorBlank: 'Le maire s’abstient',
} as const;
export type ReportTitle = (typeof REPORT_TITLES)[keyof typeof REPORT_TITLES];
export type Stage = (typeof STAGES)[number];
export type Winner = (typeof WINNERS)[number];
export type TieRule = (typeof TIE_RULES)[number];
export type NextStep = (typeof NEXT_STEPS)[number];

/** Réglages validés d'une partie. `specials` suit l'ordre de SPECIAL_ROLES. */
export interface GameConfig {
  readonly human: boolean;
  readonly electMayor: boolean;
  readonly expected: number;
  readonly wolves: number;
  /** Simples villageois du paquet. Le Voleur en ajoute deux. */
  readonly villagers: number;
  readonly specials: readonly SpecialRole[];
  readonly tie: TieRule;
  readonly reveal: boolean;
  /** Le matin, le rôle vu par la Voyante est annoncé, sans dire de qui. */
  readonly sleepwalking: boolean;
}

/** Ce que la tablette montre un instant à la personne appelée : une carte, ou la réponse du flair. */
export type Vision = { readonly name: string; readonly role: Role } | { readonly wolf: boolean };

/** Nuit en cours. Les personnes sont désignées par leur identifiant de place. */
export interface NightState {
  step: NightStep;
  stage: Stage;
  queue: NightStep[];
  vision: Vision | null;
}

/** Ce que les pouvoirs de la nuit ont décidé. Rien ne s'applique avant l'aube. */
export interface NightEffects {
  bite: string | null;
  healed: boolean;
  killed: string[];
}

export interface GameState {
  phase: Phase;
  /** Change à chaque étape. Une commande qui porte un ancien numéro est périmée. */
  turn: number;
  title: string;
  text: string;
  clips: LineId[];
  /** Personnes dont parle l'annonce : la voix peut dire leur prénom. */
  about: readonly string[];
  /** Échéance absolue de l'étape, et temps restant gelé pendant une pause. */
  until: number | null;
  remaining: number | null;
  /** 0 avant la première nuit. */
  night: number;
  /** Cartes laissées de côté avec le Voleur. Elles ne quittent le serveur que pendant son appel. */
  aside: Role[];
  current: NightState | null;
  mayor: string | null;
  ballot: 'election' | 'verdict' | 'decision';
  candidates: string[];
  leaders: string[];
  runoff: boolean;
  hunter: string | null;
  afterDeaths: 'DEBATE' | 'NIGHT';
  winner: Winner | null;
  history: string[];
}
