import { type RuleModule, withRole } from './rule.ts';

/** Il gagne s'il meurt pendant le premier tour : le vote d'ouverture ou la première nuit. Ensuite, sa carte ne vaut plus rien. */
export const ange: RuleModule = {
  id: 'ange',
  active: withRole('ange'),
  create(game) {
    let fallen: string | null = null;
    /** Le premier tour s'arrête quand le premier matin est réglé. */
    const firstRound = () => game.state.night === 0 || (game.state.night === 1 && game.state.afterDeaths === 'DEBATE');
    return {
      startsByDay: true,
      died({ id, role }) { if (role === 'ange' && firstRound()) fallen = id; },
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
