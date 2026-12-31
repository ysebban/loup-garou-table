import { idsOf } from '../../player/player.repository.ts';
import { check } from '../../shared/errors.ts';
import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

const GROUP = 3;

/** Variante de la maison : trois personnes au choix, sans place autour de la table. */
export const renard: RuleModule = {
  id: 'renard',
  active: withRole('renard'),
  create(game) {
    let nose = true;
    const call: NightCall<'renard'> = {
      kind: 'renard', acts: plays('renard'),
      human: 'Renard, réveille-toi. Montre-moi trois personnes, ou passe ton tour.',
      due: () => nose && game.players.alive().length >= GROUP,
      panel: () => ({ kind: 'renard', targets: idsOf(game.players.alive()) }),
      choose({ targets }) {
        if (!targets.length) return undefined;
        check(new Set(targets).size === GROUP, 'BAD_TARGET', 'Trois personnes différentes sont nécessaires.');
        const wolf = targets.some((id) => game.isWolf(game.playerOf(id)!));
        nose = wolf;
        return { wolf };
      },
    };
    return { call };
  },
};
