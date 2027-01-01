import { LIMITS, type SpecialRole, WOLF_ROLES } from '../../src/game/game.model.ts';
import type { Census } from '../../src/room/room.messages.ts';

export const packOf = ({ wolves, roles }: Census): number => wolves + (roles.includes('loup-blanc') ? 1 : 0);
/** Simples villageois pour compléter la table. Le Voleur en ajoute deux, pas comptés ici. */
export const villagersOf = ({ expected, wolves, roles }: Census): number => expected - wolves - roles.length;

/** Les loups doivent rester strictement minoritaires. */
export const tooManyWolves = (census: Census): boolean => packOf(census) * 2 >= census.expected;

/** Ce qui empêcherait de jouer avec ces effectifs, et comment s'en sortir. */
export function problemOf(census: Census): string | null {
  const more = census.expected < LIMITS.maxPlayers ? 'Rajoutez des joueurs ou enlevez' : 'Enlevez';
  if (tooManyWolves(census)) return `Trop de loups. ${more} des loups.`;
  return villagersOf(census) < 0 ? `La table est pleine. ${more} un loup ou un rôle.` : null;
}

/** Cartes que l'on peut retirer pour rendre la partie possible. Il reste toujours un Loup-garou. */
export function removable(census: Census): ('loup-garou' | SpecialRole)[] {
  const cards = [...(census.wolves > 1 ? ['loup-garou' as const] : []), ...census.roles];
  return tooManyWolves(census) ? cards.filter((card) => WOLF_ROLES.includes(card)) : cards;
}

export function without(census: Census, card: 'loup-garou' | SpecialRole): Census {
  return card === 'loup-garou' ? { ...census, wolves: census.wolves - 1 } : { ...census, roles: census.roles.filter((role) => role !== card) };
}
