import { type RuleModule, plays, withRole } from './rule.ts';

/** Variante de la maison : la rouille atteint un loup tiré au sort dans la meute, sans place autour de la table. */
export const chevalier: RuleModule = {
  id: 'chevalier',
  active: withRole('chevalier'),
  create(game) {
    let sick: string | null = null;
    return {
      devoured({ role }) {
        if (role === 'chevalier') sick = game.pick(game.players.alive().filter((p) => game.isWolf(p)))?.id ?? null;
      },
      dueAtDusk() {
        const due = game.playerOf(sick);
        sick = null;
        return due?.alive ? [due.id] : [];
      },
      unsettles: (alive) => alive.some((p) => p.id === sick || plays('chevalier')(p)),
      // À deux, le vote ne doit pas sauver un loup déjà condamné : la rouille passe avant sa prochaine victime.
      skipsDay: (alive) => alive.length === 2 && alive.some(({ id }) => id === sick),
    };
  },
};
