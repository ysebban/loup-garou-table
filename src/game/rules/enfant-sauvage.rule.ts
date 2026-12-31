import { idsOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

/** À la mort de son modèle, il rejoint la meute. Le changement a lieu avant la prochaine décision de victoire. */
export const enfantSauvage: RuleModule = {
  id: 'enfant-sauvage',
  active: withRole('enfant-sauvage'),
  create(game) {
    const isChild = plays('enfant-sauvage');
    let model: string | null = null;
    let orphan = false;
    const call: NightCall<'enfant-sauvage'> = {
      kind: 'enfant-sauvage', acts: isChild,
      human: 'Enfant sauvage, réveille-toi. Montre-moi la personne que tu prends pour modèle.',
      due: (night) => night === 1,
      panel: () => ({ kind: 'enfant-sauvage', targets: idsOf(game.players.alive().filter((p) => !isChild(p))) }),
      choose({ target }) { model = target; },
    };
    return {
      call,
      died({ id }) { if (id === model) orphan = true; },
      // Condamner le dernier loup en ferait un nouveau, si ce loup est son modèle.
      unsettles: (alive) => alive.some(isChild) && alive.some((p) => p.id === model && game.isWolf(p)),
      modelOf: (player) => (isChild(player) ? game.playerOf(model) : undefined),
      hunts: (player) => orphan && isChild(player),
    };
  },
};
