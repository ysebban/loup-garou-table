import { type RuleModule, always } from './rule.ts';

export const village: RuleModule = {
  id: 'village',
  active: always,
  create: (game) => ({
    victory: {
      rank: 30,
      winner(alive) {
        if (!alive.length) return 'draw';
        return alive.some((p) => game.isWolf(p)) || game.rules.some((rule) => rule.owesWolf?.(alive)) ? null : 'village';
      },
    },
  }),
};
