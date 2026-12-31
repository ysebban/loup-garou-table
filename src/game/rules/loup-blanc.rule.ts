import { idsOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, plays, withRole } from './rule.ts';

/** Il chasse avec la meute, puis peut tuer l'un des siens une nuit sur deux. Il gagne seul en vie. */
export const loupBlanc: RuleModule = {
  id: 'loup-blanc',
  active: withRole('loup-blanc'),
  create(game) {
    const isWhite = plays('loup-blanc');
    const call: NightCall<'loup-blanc'> = {
      kind: 'loup-blanc', acts: isWhite,
      human: 'Loup blanc, réveille-toi. Montre-moi un loup à éliminer, ou fais non de la tête.',
      due: (night) => night % 2 === 0,
      panel() {
        const alive = game.players.alive();
        const white = alive.find(isWhite);
        return { kind: 'loup-blanc', targets: idsOf(alive.filter((p) => p !== white && game.isWolf(p) && (!white || game.mayKill(white, p)))) };
      },
      choose({ target }) { if (target) game.effects.killed.push(target); },
    };
    return {
      call,
      hunts: isWhite,
      loner: isWhite,
      victory: { rank: 35, winner: (alive) => (alive.length === 1 && alive.every(isWhite) ? 'loup-blanc' : null) },
    };
  },
};
