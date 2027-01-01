import { check } from '../../shared/errors.ts';
import { ROLE_CATALOG } from '../game.catalog.ts';
import { WOLF_ROLES } from '../game.model.ts';
import { type NightCall, type RuleModule, actor, once, plays, withRole } from './rule.ts';

const isWolfCard = (role: string): boolean => WOLF_ROLES.includes(role);

/** Il peut échanger sa carte contre l'une des deux cartes écartées. Il joue ensuite le rôle pris, dès cette nuit. */
export const voleur: RuleModule = {
  id: 'voleur',
  active: withRole('voleur'),
  create(game) {
    const isThief = plays('voleur');
    const choice = once(game, 'voleur');
    /** Il a pris une carte. */
    let swapped = false;
    /** Aucun loup distribué : sans lui, la partie n'aurait pas de meute. */
    const lacksWolf = () => !swapped && !game.players.all().some(({ role }) => role && isWolfCard(role));
    const mustTake = () => game.state.aside.every(isWolfCard) || lacksWolf();
    /** La même phrase, qu'il garde sa carte ou non : la Voyante l'a peut-être déjà vu. */
    const TOLD = 'Le Voleur a fait son choix.';
    const take = (index: number, told: string | null) => {
      const thief = game.players.alive().find(isThief);
      if (!thief) return;
      game.tell(told, `${actor(game, 'voleur')} a pris la carte ${ROLE_CATALOG[game.state.aside[index]!].name}.`);
      [thief.role, game.state.aside[index]] = [game.state.aside[index]!, 'voleur'];
      swapped = true;
    };
    const call: NightCall<'voleur'> = {
      kind: 'voleur', acts: isThief,
      human: 'Voleur, réveille-toi. Regarde les deux cartes écartées. Montre-moi celle que tu prends, ou fais non de la tête.',
      due: choice.due,
      panel: () => ({ kind: 'voleur', targets: [], cards: [...game.state.aside], must: mustTake() }),
      choose({ card }) {
        check(!mustTake() || (card !== null && isWolfCard(game.state.aside[card]!)), 'BAD_TARGET', 'Tu dois prendre un loup.');
        if (card !== null) take(card, TOLD);
        else game.tell(TOLD, `${actor(game, 'voleur')} a gardé sa carte.`);
        choice.make();
      },
      close() {
        // Il doit prendre un loup : son absence ne change rien, et la meute ne peut pas attendre.
        // Il est encore appelé les nuits suivantes, comme tout absent : sinon, chacun saurait qu'un loup lui a été donné.
        if (choice.waits(game.players.alive()) && mustTake()) take(game.state.aside.findIndex(isWolfCard), null);
      },
    };
    return { call, pending: choice.pending, notes: choice.reminder, unsettles: choice.waits, owesWolf: (alive) => lacksWolf() && alive.some(isThief) };
  },
};
