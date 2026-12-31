import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

/** Il choisit son camp la première nuit. Sans réponse, il reste avec le village. */
export const chienLoup: RuleModule = {
  id: 'chien-loup',
  active: withRole('chien-loup'),
  create(game) {
    let pack: string | null = null;
    const call: NightCall<'chien-loup'> = {
      kind: 'chien-loup', acts: plays('chien-loup'),
      human: 'Chien-loup, réveille-toi. Montre-moi ton camp : pouce levé pour le village, pouce baissé pour la meute.',
      due: (night) => night === 1,
      panel: () => ({ kind: 'chien-loup', targets: [] }),
      choose({ camp }) {
        if (camp === 'loups') pack = game.players.alive().find(plays('chien-loup'))?.id ?? null;
      },
    };
    return { call, hunts: ({ id }) => id === pack };
  },
};
