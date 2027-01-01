import { idsOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, actor, once, plays, withRole } from './rule.ts';

/** À la mort de son modèle, il rejoint la meute. Le changement a lieu avant la prochaine décision de victoire. */
export const enfantSauvage: RuleModule = {
  id: 'enfant-sauvage',
  active: withRole('enfant-sauvage'),
  create(game) {
    const isChild = plays('enfant-sauvage');
    const choice = once(game, 'enfant-sauvage');
    let model: string | null = null;
    let orphan = false;
    /** L'histoire sait qu'il a rejoint la meute. */
    let told = false;
    const call: NightCall<'enfant-sauvage'> = {
      kind: 'enfant-sauvage', acts: isChild,
      human: 'Enfant sauvage, réveille-toi. Montre-moi la personne que tu prends pour modèle.',
      due: choice.due,
      panel: () => ({ kind: 'enfant-sauvage', targets: idsOf(game.players.alive().filter((p) => !isChild(p))) }),
      choose({ target }) {
        model = target;
        choice.make();
        game.tell('L’Enfant sauvage a choisi un modèle.', `${actor(game, 'enfant-sauvage')} a pris ${game.playerOf(target)!.name} pour modèle.`);
      },
    };
    return {
      call,
      pending: choice.pending,
      notes: choice.reminder,
      died({ id }) { if (id === model) orphan = true; },
      aftermath() {
        if (!orphan || told || !game.players.alive().some(isChild)) return;
        told = true;
        game.tell(null, `${actor(game, 'enfant-sauvage')} a rejoint la meute après la mort de ${game.playerOf(model)!.name}.`);
      },
      // Il peut encore choisir un modèle. Condamner le dernier loup en ferait un nouveau, si ce loup est son modèle.
      unsettles: (alive) => choice.waits(alive) || alive.some(isChild) && alive.some((p) => p.id === model && game.isWolf(p)),
      modelOf: (player) => (isChild(player) ? game.playerOf(model) : undefined),
      hunts: (player) => orphan && isChild(player),
    };
  },
};
