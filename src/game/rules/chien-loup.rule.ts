import { type NightCall, type RuleModule, actor, once, plays, withRole } from './rule.ts';

/** Il choisit son camp une fois. Tant qu'il n'a pas répondu, il joue avec le village. */
export const chienLoup: RuleModule = {
  id: 'chien-loup',
  active: withRole('chien-loup'),
  create(game) {
    const choice = once(game, 'chien-loup');
    let pack: string | null = null;
    const call: NightCall<'chien-loup'> = {
      kind: 'chien-loup', acts: plays('chien-loup'),
      human: 'Chien-loup, réveille-toi. Montre-moi ton camp : pouce levé pour le village, pouce baissé pour la meute.',
      due: choice.due,
      panel: () => ({ kind: 'chien-loup', targets: [] }),
      choose({ camp }) {
        choice.make();
        game.tell('Le Chien-loup a choisi son camp.', `${actor(game, 'chien-loup')} a choisi ${camp === 'loups' ? 'la meute' : 'le village'}.`);
        if (camp === 'loups') pack = game.players.alive().find(plays('chien-loup'))?.id ?? null;
      },
    };
    return {
      call, hunts: ({ id }) => id === pack, pending: choice.pending, notes: choice.reminder,
      // Il peut encore rejoindre la meute, et ne plus être sa proie.
      unsettles: choice.waits,
    };
  },
};
