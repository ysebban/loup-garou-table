import { idsOf } from '../../player/player.repository.ts';
import { check } from '../../shared/errors.ts';
import { type NightCall, type RuleModule, actor, plays, whiteNight, withRole } from './rule.ts';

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
        const victim = game.attacked();
        check(!save || (potions.life && victim), 'BAD_POTION', 'Potion indisponible.');
        const witch = actor(game, 'sorciere');
        /** Sa potion de vie peut devoir rester secrète. Le poison, lui, est toujours annoncé. */
        const told = (line: string) => (!whiteNight(game) ? line : target === null ? 'La Sorcière a fait son choix.' : null);
        if (!save && target === null) game.tell(told('La Sorcière n’a pas utilisé de potion.'), `${witch} n’a pas utilisé de potion.`);
        if (save) {
          // Pas « a sauvé » : elle peut aussi empoisonner la même personne.
          game.tell(told('La Sorcière a utilisé sa potion de vie.'), `${witch} a utilisé sa potion de vie sur ${victim!.name}.`);
          potions.life = false;
          game.effects.healed = true;
        }
        if (target !== null) {
          potions.death = false;
          game.effects.killed.push(target);
          game.tell('La Sorcière a tué.', `${witch} a empoisonné ${game.playerOf(target)!.name}.`);
        }
      },
    };
    const left = (kind: string, full: boolean) => `Potion de ${kind} : ${full ? 'il t’en reste une' : 'déjà utilisée'}.`;
    return {
      call,
      notes: ({ role }) => (role !== 'sorciere' ? [] : [left('vie', potions.life), left('mort', potions.death)]),
      unsettles: (alive) => (potions.life || potions.death) && alive.some(plays('sorciere')),
    };
  },
};
