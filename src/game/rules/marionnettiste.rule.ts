import { type RuleModule, plays, withRole } from './rule.ts';

/** La marionnette encaisse la première attaque de la meute. Ensuite, la personne reste en jeu sans parler. */
export const marionnettiste: RuleModule = {
  id: 'marionnettiste',
  active: withRole('marionnettiste'),
  create(game) {
    let broken: string | null = null;
    let tonight = false;
    return {
      dusk() { tonight = false; },
      absorbs({ id, role }) {
        if (role !== 'marionnettiste' || broken) return false;
        broken = id;
        tonight = true;
        return true;
      },
      unsettles: (alive) => !broken && alive.some(plays('marionnettiste')),
      notes: ({ id, role }) => (role !== 'marionnettiste' ? [] : [id === broken ? 'Ta marionnette est brisée. Tu ne parles plus.' : 'Ta marionnette est intacte.']),
      mutes: ({ id }) => id === broken,
      morning() {
        const player = game.playerOf(broken);
        // Le chagrin a pu l'emporter la même nuit : il n'y a alors plus personne à faire taire.
        if (!tonight || !player?.alive) return [];
        return [{ line: 'puppet', text: `La marionnette de ${player.name} s’est brisée. ${player.name} reste en jeu et vote, mais ne parle plus.` }];
      },
    };
  },
};
