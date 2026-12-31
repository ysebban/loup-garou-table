import { type RuleModule, plays, withRole } from './rule.ts';

/** Son tir suspend la partie. Le moteur ouvre l'étape après l'annonce des morts. */
export const chasseur: RuleModule = {
  id: 'chasseur',
  active: withRole('chasseur'),
  create: (game) => ({
    died({ id, role }) { if (role === 'chasseur') game.state.hunter = id; },
    unsettles: (alive) => alive.some(plays('chasseur')),
  }),
};
