import type { TabletTable } from '../../src/game/game.messages.ts';
import { NIGHT_TITLES, REPORT_TITLES, type Winner } from '../../src/game/game.model.ts';

export type SceneName = 'village' | 'salon' | 'distribution' | 'clairiere' | 'meute' | 'aube' | 'place' | 'tribunal'
  | 'fin-village' | 'fin-loups' | 'fin-amoureux' | 'fin-ange' | 'fin-loup-blanc' | 'fin-personne';

export interface Mood {
  /** Fenêtres allumées, une par habitant. */
  readonly lit?: number;
  /** Paires d'yeux dans les ronces, une par loup annoncé à la création. */
  readonly eyes?: number;
  /** Avancée du soir sur la place, de 0 à 1. */
  readonly dusk?: number;
}

export const ENDINGS: Record<Winner, SceneName> = {
  village: 'fin-village', loups: 'fin-loups', amoureux: 'fin-amoureux', ange: 'fin-ange', 'loup-blanc': 'fin-loup-blanc', draw: 'fin-personne',
};

/** Durée d'un débat, en secondes, après laquelle il fait nuit sur la place. Rien ne s'arrête pour autant. */
const NIGHTFALL = 240;

/**
 * Décor d'une étape, commencée depuis `elapsed` secondes. Il dépend seulement de ce que la tablette annonce déjà à toute la table :
 * une aube sans mort est claire, une aube endeuillée est sombre, comme l'annonce lue à voix haute ;
 * la meute n'apparaît que pendant son propre appel, et rien ne change selon la cible ou l'issue d'une action.
 */
export function momentOf(table: TabletTable, elapsed = 0): [SceneName, Mood?] {
  switch (table.phase) {
    case 'LOBBY': return ['salon', { lit: table.players.filter((p) => p.online).length }];
    case 'CARDS': return ['distribution'];
    case 'BOND': return ['clairiere'];
    case 'NIGHT': return [table.title === NIGHT_TITLES.loups || table.title === NIGHT_TITLES['loup-blanc'] ? 'meute' : 'clairiere'];
    case 'REPORT': return table.title !== REPORT_TITLES.dawn ? ['tribunal'] : ['aube', { dusk: table.text.includes('Aucune élimination') ? 0 : .5 }];
    case 'DEBATE': return ['place', { dusk: Math.min(1, elapsed / NIGHTFALL) }];
    case 'VOTE': case 'TIE': case 'HUNTER': return ['tribunal'];
    case 'ENDED': return [ENDINGS[table.winner]];
  }
}
