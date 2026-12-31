import { idsOf } from '../../player/player.repository.ts';
import { check } from '../../shared/errors.ts';
import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

export const sorciere: RuleModule = {
  id: 'sorciere',
  active: withRole('sorciere'),
  create(game) {
    const potions = { life: true, death: true };
    const call: NightCall<'sorciere'> = {
      kind: 'sorciere', acts: plays('sorciere'),
      human: 'Sorcière, réveille-toi. Je vais te montrer la victime éventuelle. Indique-moi tes potions.',
      // Les deux potions bues, elle n'a plus rien à décider. Tant qu'il lui en reste une, l'appel ne dit pas laquelle.
      due: () => potions.life || potions.death,
      panel() {
        const victim = game.attacked();
        const alive = game.players.alive();
        const witch = alive.find((p) => p.role === 'sorciere');
        return {
          kind: 'sorciere', victim: victim?.name ?? null, life: potions.life && victim !== undefined, death: potions.death,
          targets: potions.death ? idsOf(alive.filter((p) => p !== witch && (!witch || game.mayKill(witch, p)))) : [],
        };
      },
      choose({ save, target }) {
        check(!save || (potions.life && game.attacked()), 'BAD_POTION', 'Potion indisponible.');
        if (save) {
          potions.life = false;
          game.effects.healed = true;
        }
        if (target !== null) {
          potions.death = false;
          game.effects.killed.push(target);
        }
      },
    };
    return { call, unsettles: (alive) => (potions.life || potions.death) && alive.some(plays('sorciere')) };
  },
};
