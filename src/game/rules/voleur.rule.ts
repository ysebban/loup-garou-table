import { check } from '../../shared/errors.ts';
import { WOLF_ROLES } from '../game.model.ts';
import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

const isWolfCard = (role: string): boolean => WOLF_ROLES.includes(role);

/** Il peut échanger sa carte contre l'une des deux cartes écartées. Il joue ensuite le rôle pris, dès cette nuit. */
export const voleur: RuleModule = {
  id: 'voleur',
  active: withRole('voleur'),
  create(game) {
    const isThief = plays('voleur');
    let done = false;
    /** Aucun loup distribué : sans lui, la partie n'aurait pas de meute. */
    const lacksWolf = () => !done && !game.players.all().some(({ role }) => role && isWolfCard(role));
    const mustTake = () => game.state.aside.every(isWolfCard) || lacksWolf();
    const take = (index: number) => {
      const thief = game.players.alive().find(isThief);
      if (!thief) return;
      [thief.role, game.state.aside[index]] = [game.state.aside[index]!, 'voleur'];
      done = true;
    };
    const call: NightCall<'voleur'> = {
      kind: 'voleur', acts: isThief,
      human: 'Voleur, réveille-toi. Regarde les deux cartes écartées. Montre-moi celle que tu prends, ou fais non de la tête.',
      due: (night) => night === 1,
      panel: () => ({ kind: 'voleur', targets: [], cards: [...game.state.aside], must: mustTake() }),
      choose({ card }) {
        check(!mustTake() || (card !== null && isWolfCard(game.state.aside[card]!)), 'BAD_TARGET', 'Tu dois prendre un loup.');
        if (card !== null) take(card);
        done = true;
      },
      close() {
        if (!done && mustTake()) take(game.state.aside.findIndex(isWolfCard));
        done = true;
      },
    };
    return { call, owesWolf: (alive) => lacksWolf() && alive.some(isThief) };
  },
};
