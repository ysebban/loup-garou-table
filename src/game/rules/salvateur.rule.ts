import { idsOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, actor, plays, whiteNight, withRole } from './rule.ts';

export const salvateur: RuleModule = {
  id: 'salvateur',
  active: withRole('salvateur'),
  create(game) {
    let previous: string | null = null;
    let guarded: string | null = null;
    const call: NightCall<'salvateur'> = {
      kind: 'salvateur', acts: plays('salvateur'),
      human: 'Salvateur, réveille-toi. Montre-moi qui protéger cette nuit.',
      panel: () => ({ kind: 'salvateur', targets: idsOf(game.players.alive().filter(({ id }) => id !== previous)) }),
      choose({ target }) { guarded = target; },
    };
    return {
      call,
      notes({ role }) {
        if (role !== 'salvateur') return [];
        // Pendant la reconnaissance, il n'a pas encore choisi pour cette nuit.
        const last = game.playerOf(game.state.phase === 'BOND' ? previous : guarded);
        return [last?.alive ? `La nuit dernière, tu as protégé ${last.name}. Choisis quelqu’un d’autre à ton prochain réveil.` : 'Tu peux protéger n’importe qui à ton prochain réveil.'];
      },
      // Une nuit sans choix interrompt la série : la même personne redevient possible.
      dusk() { previous = guarded; guarded = null; },
      protects: ({ id }) => id === guarded,
      recount() {
        const target = game.playerOf(guarded);
        if (!target) return;
        const saved = game.effects.bite === guarded && !game.attacked();
        // « a veillé sur » reste vrai quand sa protection n'a rien arrêté, comme pour la Petite fille.
        game.tell(saved && !whiteNight(game) ? 'Le Salvateur a sauvé quelqu’un de la meute.' : 'Le Salvateur a veillé sur quelqu’un.', `${actor(game, 'salvateur')} a ${saved ? `sauvé ${target.name} de la meute` : `veillé sur ${target.name}`}.`);
      },
      unsettles: (alive) => alive.some(plays('salvateur')),
    };
  },
};
