import type { PublicTable } from '../../src/game/game.messages.ts';
import type { Role } from '../../src/game/game.model.ts';
import type { Census } from '../../src/room/room.messages.ts';
import { villagersOf } from '../room/census.ts';

export type Cards = readonly (readonly [role: Role, count: number])[];

/** Cartes du paquet, telles que la table les a choisies. Le Voleur ajoute deux villageois. */
export const deckOf = (census: Census): Cards => ([
  ['loup-garou', census.wolves],
  ...census.roles.map((role) => [role, 1] as const),
  ['villageois', villagersOf(census) + (census.roles.includes('voleur') ? 2 : 0)],
] satisfies Cards).filter(([, count]) => count > 0);

/** Cartes encore en jeu : le paquet, moins les cartes des morts. Tout vient de ce que le village sait déjà. */
export const cardsLeft = ({ revealed, ...census }: Pick<PublicTable, 'expected' | 'wolves' | 'roles' | 'revealed'>): Cards =>
  deckOf(census).map(([role, count]) => [role, count - revealed.filter((dead) => dead.role === role).length] as const)
    .filter(([, count]) => count > 0);
