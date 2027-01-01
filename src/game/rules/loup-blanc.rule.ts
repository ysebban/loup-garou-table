import { idsOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, actor, plays, withRole } from './rule.ts';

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
      choose({ target }) {
        if (target) game.effects.killed.push(target);
        // Il ne tue que dans la meute : dire qu'il a tué donnerait le camp d'un Chien-loup trouvé mort.
        game.tell('Le Loup blanc a fait son choix.',
          `${actor(game, 'loup-blanc')} ${target ? `a tué ${game.playerOf(target)!.name}` : 'n’a tué personne'}.`);
      },
    };
    return {
      call,
      hunts: isWhite,
      loner: isWhite,
      notes(player) {
        if (!isWhite(player)) return [];
        // Ne rien dire de la meute actuelle : elle a pu changer depuis qu'il l'a vue.
        const spared = game.partnerOf(player) ? ' Jamais ton amour.' : '';
        const { night, phase } = game.state;
        if (phase === 'BOND' && night % 2 === 0) return [`Cette nuit, tu pourras tuer un autre loup, s’il en reste.${spared}`];
        return [((night + 1) % 2 === 0 ? 'La nuit prochaine, tu pourras tuer un autre loup, s’il en reste. Choisis dès maintenant.'
          : 'Dans 2 nuits, tu pourras tuer un autre loup, s’il en reste. Commence à réfléchir.') + spared];
      },
      victory: { rank: 35, winner: (alive) => (alive.length === 1 && alive.every(isWhite) ? 'loup-blanc' : null) },
    };
  },
};
