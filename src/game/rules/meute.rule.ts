import type { Player } from '../../player/player.model.ts';
import { idsOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, always } from './rule.ts';

export const meute: RuleModule = {
  id: 'meute',
  active: always,
  create(game) {
    const call: NightCall<'loups'> = {
      kind: 'loups', acts: (player) => game.isWolf(player),
      human: 'Loups-Garous, réveillez-vous. En silence, mettez-vous d’accord et montrez-moi votre victime.',
      // S'il ne reste que des loups, seul le Loup blanc peut encore frapper.
      due: () => game.players.alive().some((p) => !game.isWolf(p)),
      panel() {
        const alive = game.players.alive();
        const [wolf, ...others] = alive.filter((p) => game.isWolf(p));
        // À plusieurs, on ne sait pas qui confirme. Retirer un nom trahirait le couple au reste de la meute.
        const allowed = (p: Player) => others.length > 0 || !wolf || game.mayKill(wolf, p);
        return { kind: 'loups', targets: idsOf(alive.filter((p) => !game.isWolf(p) && allowed(p))) };
      },
      choose({ target }) { game.effects.bite = target; },
    };
    return {
      call,
      // Règle de la boîte : plus un seul villageois. `denouement` arrête plus tôt une partie déjà jouée.
      victory: { rank: 40, winner: (alive) => (alive.every((p) => game.isWolf(p) && !game.isLoner(p)) ? 'loups' : null) },
    };
  },
};
