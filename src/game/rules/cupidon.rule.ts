import { idsOf } from '../../player/player.repository.ts';
import { check } from '../../shared/errors.ts';
import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

/** Cupidon et le couple : une seule règle, car le lien n'existe que par lui. */
export const cupidon: RuleModule = {
  id: 'cupidon',
  active: withRole('cupidon'),
  create(game) {
    let lovers: readonly string[] = [];
    const call: NightCall<'cupidon'> = {
      kind: 'cupidon', acts: plays('cupidon'),
      human: 'Cupidon, réveille-toi. Montre-moi les deux amoureux.',
      due: (night) => night === 1,
      panel: () => ({ kind: 'cupidon', targets: idsOf(game.players.alive()) }),
      choose({ target, second }) {
        check(target !== second, 'BAD_TARGET', 'Deux personnes différentes sont nécessaires.');
        lovers = [target, second];
      },
    };
    return {
      call,
      // Même réveil si Cupidon n'a choisi personne : rien ne doit le trahir.
      bonds: (night) => night === 1,
      forbids: (actor, target) => actor.id !== target.id && lovers.includes(actor.id) && lovers.includes(target.id),
      drags: (dead) => (lovers.some((id) => dead.has(id)) ? lovers : []),
      // Un loup et sa proie qui s'aiment ne joueront pas pour leur camp.
      unsettles(alive) {
        const couple = alive.filter(({ id }) => lovers.includes(id));
        return couple.length === 2 && couple.filter((p) => game.isWolf(p)).length === 1;
      },
      partnerOf: ({ id }) => (lovers.includes(id) ? game.playerOf(lovers.find((other) => other !== id) ?? null) : undefined),
      victory: {
        rank: 10,
        // Un couple de camps opposés, ou avec une personne qui joue seule, gagne ensemble une fois seul en vie.
        winner: (alive) => (alive.length === 2 && alive.every(({ id }) => lovers.includes(id))
          && (alive.filter((p) => game.isWolf(p)).length === 1 || alive.some((p) => game.isLoner(p))) ? 'amoureux' : null),
      },
    };
  },
};
