import type { GameSetup } from '../room/room.messages.ts';
import { check } from '../shared/errors.ts';
import { shuffle } from '../shared/random.ts';
import { type GameConfig, type Role, SPECIAL_ROLES, WOLF_ROLES } from './game.model.ts';

/** Cartes laissées de côté avec le Voleur. */
const ASIDE = 2;

/** Règles de composition. La forme et les bornes sont déjà contrôlées par le schéma GameSetup. */
export function configure(setup: GameSetup): GameConfig {
  const { expected, wolves, roles, tie, reveal, sleepwalking } = setup;
  const wanted = wolves + roles.length;
  check(wanted <= expected, 'TOO_MANY_ROLES',
    `${wolves} loup(s) + ${roles.length} rôle(s) spéciaux = ${wanted} > ${expected} joueurs.`);
  const pack = wolves + (roles.includes('loup-blanc') ? 1 : 0);
  check(pack < expected - pack, 'TOO_MANY_WOLVES', 'Les loups doivent être strictement minoritaires.');
  check(!sleepwalking || roles.includes('voyante'), 'BAD_CONFIG', 'Le Somnambulisme demande une Voyante.');
  return {
    human: setup.human, electMayor: setup.electMayor,
    expected, wolves, villagers: expected - wanted + (roles.includes('voleur') ? ASIDE : 0), tie, reveal, sleepwalking,
    specials: SPECIAL_ROLES.filter((role) => roles.includes(role)),
  };
}

/** Mélange et distribue. Avec le Voleur, deux cartes restent de côté. */
export function deal(config: GameConfig, random: () => number): { hands: Role[]; aside: Role[] } {
  const deck = shuffle(deckOf(config), random);
  const [hands, aside] = [deck.slice(0, config.expected), deck.slice(config.expected)];
  // Le loup et le Voleur tous deux écartés : personne ne pourrait plus faire entrer la meute en jeu.
  if (!hands.some((role) => WOLF_ROLES.includes(role) || role === 'voleur')) {
    const seat = Math.floor(random() * hands.length);
    const wolf = aside.findIndex((role) => WOLF_ROLES.includes(role));
    [hands[seat], aside[wolf]] = [aside[wolf]!, hands[seat]!];
  }
  return { hands, aside };
}

export function deckOf(config: GameConfig): Role[] {
  return [
    ...Array<Role>(config.wolves).fill('loup-garou'),
    ...config.specials,
    ...Array<Role>(config.villagers).fill('villageois'),
  ];
}
