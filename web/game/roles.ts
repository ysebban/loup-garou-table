import { BROKEN_PUPPET, GROUNDED, HONEST, ROLE_CATALOG, type RoleText, TAMED, TURNED } from '../../src/game/game.catalog.ts';
import type { Role } from '../../src/game/game.model.ts';
import ange from '../assets/cards/ange.webp';
import chasseur from '../assets/cards/chasseur.webp';
import chevalier from '../assets/cards/chevalier.webp';
import chienLoup from '../assets/cards/chien-loup.webp';
import cupidon from '../assets/cards/cupidon.webp';
import enfantSauvage from '../assets/cards/enfant-sauvage.webp';
import idiot from '../assets/cards/idiot.webp';
import loupBlanc from '../assets/cards/loup-blanc.webp';
import loupGarou from '../assets/cards/loup-garou.webp';
import marionnettiste from '../assets/cards/marionnettiste.webp';
import brokenPuppet from '../assets/cards/marionnettiste-muet.webp';
import petiteFille from '../assets/cards/petite-fille.webp';
import renard from '../assets/cards/renard.webp';
import salvateur from '../assets/cards/salvateur.webp';
import sorciere from '../assets/cards/sorciere.webp';
import villageois from '../assets/cards/villageois.webp';
import voleur from '../assets/cards/voleur.webp';
import voyante from '../assets/cards/voyante.webp';
import { html } from '../shared/html.ts';

const CARDS: Record<Role, string> = {
  ange, chasseur, chevalier, 'chien-loup': chienLoup, cupidon, 'enfant-sauvage': enfantSauvage, idiot, 'loup-blanc': loupBlanc, 'loup-garou': loupGarou, marionnettiste, 'petite-fille': petiteFille, renard, salvateur, sorciere, villageois, voleur, voyante,
};

export const ROLE_IDS = Object.keys(ROLE_CATALOG) as Role[];

/** Ce que la partie a changé pour cette personne depuis la distribution. */
export interface CardChange { readonly muted?: boolean; readonly turned?: boolean; readonly night?: number; readonly bonding?: boolean }

/** Cartes dont l'effet est passé. La première nuit de l'Ange dure jusqu'au matin. */
const SETTLED: Partial<Record<Role, RoleText>> = { 'chien-loup': TAMED, voleur: HONEST, ange: GROUNDED };

/** Carte telle que les écrans la montrent : textes et illustration. Sans changement, c'est celle du livret. */
export const roleCard = (role: Role, { muted, turned, night, bonding }: CardChange = {}) => {
  if (muted && role === 'marionnettiste') return { ...BROKEN_PUPPET, image: brokenPuppet };
  const text = turned ? TURNED[role] : night && !(bonding && role === 'ange') ? SETTLED[role] : null;
  return { ...(text ?? ROLE_CATALOG[role]), image: CARDS[role] };
};

/** Ce que fait le rôle, moment par moment. */
export const roleLines = (lines: RoleText['lines']) =>
  html`<dl class="moments">${lines.map(([moment, text]) => html`<div><dt>${moment}</dt> <dd>${text}</dd></div>`)}</dl>`;

/** Charge toutes les illustrations d'avance : aucune requête ne trahit ensuite la carte regardée. */
export function preloadCards(): void {
  for (const image of [...Object.values(CARDS), brokenPuppet]) new Image().src = image;
}
