import { ange } from './ange.rule.ts';
import { chasseur } from './chasseur.rule.ts';
import { chevalier } from './chevalier.rule.ts';
import { chienLoup } from './chien-loup.rule.ts';
import { cupidon } from './cupidon.rule.ts';
import { denouement } from './denouement.rule.ts';
import { enfantSauvage } from './enfant-sauvage.rule.ts';
import { idiot } from './idiot.rule.ts';
import { loupBlanc } from './loup-blanc.rule.ts';
import { marionnettiste } from './marionnettiste.rule.ts';
import { meute } from './meute.rule.ts';
import { petiteFille } from './petite-fille.rule.ts';
import { renard } from './renard.rule.ts';
import type { RuleModule } from './rule.ts';
import { salvateur } from './salvateur.rule.ts';
import { somnambulisme } from './somnambulisme.rule.ts';
import { sorciere } from './sorciere.rule.ts';
import { village } from './village.rule.ts';
import { voleur } from './voleur.rule.ts';
import { voyante } from './voyante.rule.ts';

/**
 * Toutes les règles du jeu. Les appels suivent NIGHT_ORDER et les victoires leur rang.
 * Seules les annonces du matin suivent l'ordre de cette liste.
 */
export const RULES: readonly RuleModule[] = [
  village, meute, cupidon, voyante, salvateur, petiteFille, sorciere, chasseur, marionnettiste, somnambulisme, renard, chevalier, idiot,
  chienLoup, enfantSauvage, voleur, ange, loupBlanc, denouement,
];
