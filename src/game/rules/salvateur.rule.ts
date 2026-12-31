import { idsOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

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
      // Une nuit sans choix interrompt la série : la même personne redevient possible.
      dusk() { previous = guarded; guarded = null; },
      protects: ({ id }) => id === guarded,
      unsettles: (alive) => alive.some(plays('salvateur')),
    };
  },
};
