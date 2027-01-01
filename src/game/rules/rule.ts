import type { LineId } from '../../narration/narration.lines.ts';
import type { Player } from '../../player/player.model.ts';
import { ROLE_CATALOG } from '../game.catalog.ts';
import type { Game } from '../game.core.ts';
import type { NightChoiceInput, NightPanel } from '../game.messages.ts';
import type { GameConfig, NightChoice, Role, SpecialRole, Winner } from '../game.model.ts';

/** Ce que la tablette demande à la personne appelée. Le moteur y ajoute l'étape. */
type Acting = Extract<NightPanel, { stage: 'acting' }>;
export type Panel = Acting extends infer A ? A extends Acting ? Omit<A, 'stage'> : never : never;
/** Réponse de la tablette pour l'appel `K`. */
type Choice<K> = NightChoiceInput extends infer I ? I extends NightChoiceInput ? K extends I['kind'] ? I : never : never : never;

export interface NightCall<K extends NightChoice = NightChoice> {
  readonly kind: K;
  /** L'appel n'a lieu que si une personne concernée est en vie au coucher. */
  acts(player: Player): boolean;
  /** Consigne lue par un MJ humain. */
  readonly human: string;
  /** Sans cette règle, l'appel a lieu toutes les nuits. Voir `once` pour un choix à faire une seule fois. */
  due?(night: number): boolean;
  /** Les cibles présentées. Le moteur refuse toute autre réponse : écran et serveur suivent la même liste. */
  panel(voter?: Player): Panel;
  /** L'appel se termine, avec ou sans réponse. */
  close?(): void;
  /** Enregistre un choix. Rend ce que la tablette montre un instant : la carte d'une personne, ou la réponse du flair. */
  choose(choice: Choice<K>, voter?: Player): Player | { readonly wolf: boolean } | void;
  /** Dépouille les votes des téléphones quand plusieurs personnes répondent. Vrai si un second tour commence. */
  tally?(): boolean;
}

/** Annonce publique d'une règle. Le texte affiché est celui de la prise, sauf s'il cite un prénom. */
export interface Notice {
  readonly line: LineId;
  readonly text?: string;
}

/**
 * Points d'intervention d'une règle dans la partie. Chacun est facultatif.
 * Une règle garde ses propres souvenirs dans sa fermeture : aucune autre ne peut les lire ni les modifier.
 */
export interface Rule {
  readonly call?: NightCall;
  /** Le village se couche, avant le premier appel. */
  dusk?(): void;
  /** Arrête l'attaque de la meute. */
  protects?(victim: Player): boolean;
  /** Rend toute protection inutile pour cette victime. */
  exposes?(victim: Player): boolean;
  /** La Voyante vient de voir la carte de cette personne. */
  saw?(player: Player): void;
  /** L'attaque de la meute allait tuer cette personne : la règle peut encaisser le coup à sa place. */
  absorbs?(victim: Player): boolean;
  /** L'attaque de la meute tue cette personne. Les morts de la nuit ne sont pas encore appliquées. */
  devoured?(victim: Player): void;
  /** La nuit est finie et personne n'est encore mort : dernier moment pour raconter ce qu'elle a donné. Voir `Game.tell`. */
  recount?(): void;
  /** Ces morts viennent d'être appliquées : ce qu'elles ont changé rejoint l'histoire, pour la fin seulement. */
  aftermath?(): void;
  /** Morts dues à la tombée de la nuit. Demandées une seule fois par soir. */
  dueAtDusk?(): readonly string[];
  /** Le matin, une fois toutes les morts de la nuit appliquées. */
  morning?(): readonly Notice[];
  /** Le village vient de condamner cette personne. Rendre une annonce la laisse en vie. */
  pardons?(condemned: Player): Notice | void;
  /** Cette personne a perdu son droit de vote, et ne peut plus être maire. Tout le village le sait. */
  disenfranchises?(player: Player): boolean;
  /** Cette personne ne parle plus. Tout le village le sait. */
  mutes?(player: Player): boolean;
  /** Personnes entraînées par ces morts, dans la même annonce. */
  drags?(dead: ReadonlySet<string>): readonly string[];
  /** Une personne vient de mourir, quelle qu'en soit la cause. */
  died?(player: Player): void;
  /**
   * Interdit à une personne d'en éliminer une autre, par le vote ou par un pouvoir dont l'auteur est certain.
   * La cible disparaît de la liste, et le serveur refuse son nom.
   */
  forbids?(actor: Player, target: Player): boolean;
  /** Cette nuit-là, tout le village se réveille un instant pour regarder sa propre carte. */
  bonds?(night: number): boolean;
  /** Personne liée à celle-ci, montrée sur son seul téléphone. */
  partnerOf?(player: Player): Player | undefined;
  /** Modèle choisi par cette personne, montré sur son seul téléphone. */
  modelOf?(player: Player): Player | undefined;
  /** Cette personne peut encore gagner avec le but inscrit sur sa carte, avant qu'il ne change. */
  pending?(player: Player): boolean;
  /** Où en est le pouvoir de cette personne, en vie. Ces phrases ne vont qu'à son téléphone, et jamais la nuit. */
  notes?(player: Player): readonly string[];
  /** Cette personne chasse avec la meute, quelle que soit sa carte. */
  hunts?(player: Player): boolean;
  /** Cette personne joue seule : aucun camp ne gagne avec elle. */
  loner?(player: Player): boolean;
  /** Un loup doit encore entrer en jeu : le village n'a pas encore gagné. */
  owesWolf?(alive: readonly Player[]): boolean;
  /** Un débat et un vote ont lieu avant la première nuit. */
  readonly startsByDay?: true;
  /** Le vote ne peut plus rien changer : le soir tombe tout de suite. */
  skipsDay?(alive: readonly Player[]): boolean;
  /** Ce pouvoir ou ce lien peut encore renverser une partie qui semble jouée. Voir `denouement`. */
  unsettles?(alive: readonly Player[]): boolean;
  /** Condition de victoire, examinée une fois toutes les morts appliquées. Le plus petit rang passe en premier. */
  readonly victory?: {
    readonly rank: number;
    winner(alive: readonly Player[]): Winner | null;
    /** Explique une victoire que la chronique ne permet pas de comprendre. */
    story?(): string;
  };
}

export interface RuleModule {
  readonly id: string;
  readonly active: (config: GameConfig) => boolean;
  /** Une règle neuve par partie. */
  readonly create: (game: Game) => Rule;
}

/**
 * Choix à faire une seule fois. Sans réponse, la personne est rappelée chaque nuit : une absence ne lui coûte pas son pouvoir.
 * Une carte écartée l'est aussi : ne plus l'appeler dirait qu'elle manque, ou ce que le Voleur vient de prendre.
 */
export function once(game: Game, role: SpecialRole) {
  let made = false;
  const waits = (alive: readonly Player[]) => !made && alive.some(plays(role));
  return {
    make() { made = true; },
    due: () => !made && (waits(game.players.alive()) || game.state.aside.includes(role)),
    waits,
    /** Cette personne n'a pas encore répondu. */
    pending: (player: Player) => !made && player.role === role,
    /** Après l'appel de cette nuit, pour ne pas le dire trop tôt. */
    reminder: (player: Player): string[] => (made || player.role !== role || !game.state.night || game.state.phase === 'BOND' ? []
      : ['Tu n’as pas encore choisi. On t’appellera de nouveau la nuit prochaine.']),
  };
}

/** « Léa (Voyante) » : qui joue ce rôle, pour l'histoire racontée à la fin. */
export const actor = (game: Game, role: SpecialRole): string =>
  `${game.players.alive().find(plays(role))?.name ?? 'Personne'} (${ROLE_CATALOG[role].name})`;

/**
 * Cette nuit, le Loup blanc peut tuer l'un des siens. Le matin ne dit alors rien du sort de la morsure :
 * la savoir arrêtée désignerait sa victime, et le camp d'un Chien-loup avec elle.
 */
export const whiteNight = ({ config, state }: Game): boolean => config.specials.includes('loup-blanc') && state.night % 2 === 0;

/** Souvenirs gardés par une règle. Une table oubliée rejoue des nuits sans fin. */
const MEMORY = 15;
export function remember(memories: string[], memory: string): void {
  if (memories.push(memory) > MEMORY) memories.shift();
}

export const always = () => true;
export const plays = (role: Role) => (player: Player): boolean => player.role === role;
export const withRole = (role: SpecialRole) => ({ specials }: GameConfig): boolean => specials.includes(role);
