import { idsOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

export const voyante: RuleModule = {
  id: 'voyante',
  active: withRole('voyante'),
  create(game) {
    const call: NightCall<'voyante'> = {
      kind: 'voyante', acts: plays('voyante'),
      human: 'Voyante, réveille-toi. Montre-moi la personne dont tu veux voir la carte.',
      panel: () => ({ kind: 'voyante', targets: idsOf(game.players.alive().filter((p) => p.role !== 'voyante')) }),
      choose: ({ target }) => game.playerOf(target),
    };
    return { call };
  },
};
