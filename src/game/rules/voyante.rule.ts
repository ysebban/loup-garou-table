import { idsOf } from '../../player/player.repository.ts';
import { ROLE_CATALOG } from '../game.catalog.ts';
import { type NightCall, type RuleModule, actor, plays, remember, withRole } from './rule.ts';

export const voyante: RuleModule = {
  id: 'voyante',
  active: withRole('voyante'),
  create(game) {
    const visions: string[] = [];
    const call: NightCall<'voyante'> = {
      kind: 'voyante', acts: plays('voyante'),
      human: 'Voyante, réveille-toi. Montre-moi la personne dont tu veux voir la carte.',
      panel: () => ({ kind: 'voyante', targets: idsOf(game.players.alive().filter((p) => p.role !== 'voyante')) }),
      choose({ target }) {
        const seen = game.playerOf(target)!;
        remember(visions, `Nuit ${game.state.night} · ${seen.name} : ${ROLE_CATALOG[seen.role!].name}.`);
        game.tell('La Voyante a regardé une carte.', `${actor(game, 'voyante')} a vu la carte de ${seen.name} : ${ROLE_CATALOG[seen.role!].name}.`);
        return seen;
      },
    };
    return {
      call,
      notes: ({ role }) => (role !== 'voyante' ? [] : visions.length ? visions : ['Tu n’as encore vu aucune carte.']),
    };
  },
};
