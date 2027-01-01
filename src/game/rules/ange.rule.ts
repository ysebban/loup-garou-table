import type { Player } from '../../player/player.model.ts';
import { type RuleModule, withRole } from './rule.ts';

/** Il gagne s'il meurt pendant le premier tour : le vote d'ouverture ou la première nuit. Ensuite, sa carte ne vaut plus rien. */
export const ange: RuleModule = {
  id: 'ange',
  active: withRole('ange'),
  create(game) {
    let fallen: string | null = null;
    /** Le premier tour s'arrête quand le premier matin est réglé. */
    const firstRound = () => game.state.night === 0 || (game.state.night === 1 && game.state.afterDeaths === 'DEBATE');
    /** Le matin venu, seul le dernier tir du Chasseur peut encore le faire gagner. Une fois sa victoire acquise, sa carte ne change plus. */
    const pending = ({ id, role }: Player) => role === 'ange'
      && (fallen === id || game.state.night === 0 || (game.state.night === 1 && game.state.phase === 'BOND') || (firstRound() && game.state.hunter !== null));
    return {
      startsByDay: true,
      died({ id, role }) { if (role === 'ange' && firstRound()) fallen = id; },
      pending,
      notes(player) {
        if (player.role !== 'ange') return [];
        if (pending(player)) return ['Essaie de mourir avant la fin du premier matin.'];
        // Son couple n'a peut-être plus de camp.
        return [game.partnerOf(player) ? 'Trop tard : mourir ne te fait plus gagner.' : 'Trop tard : tu joues avec le village.'];
      },
      victory: {
        rank: 5,
        winner() {
          const angel = game.playerOf(fallen);
          return angel ? game.partnerOf(angel) ? 'amoureux' : 'ange' : null;
        },
        story() {
          const angel = game.playerOf(fallen)!;
          const partner = game.partnerOf(angel);
          return partner ? `${angel.name} était l’Ange et aimait ${partner.name}. Sa mort au premier tour les fait gagner ensemble.`
            : `${angel.name} était l’Ange. Sa mort au premier tour lui donne la victoire.`;
        },
      },
    };
  },
};
