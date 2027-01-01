import { idsOf, namesOf } from '../../player/player.repository.ts';
import { type NightCall, type RuleModule, always, whiteNight } from './rule.ts';

export const meute: RuleModule = {
  id: 'meute',
  active: always,
  create(game) {
    /** Ex æquo du premier tour, quand la meute vote au téléphone. */
    let tied: readonly string[] | null = null;
    /** Loups qui se sont vus au dernier réveil de la meute. */
    let met: readonly string[] = [];
    /** Encore une égalité au second tour. */
    let split = false;
    const call: NightCall<'loups'> = {
      kind: 'loups', acts: (player) => game.isWolf(player),
      human: 'Loups-Garous, réveillez-vous. En silence, mettez-vous d’accord et montrez-moi votre victime.',
      // S'il ne reste que des loups, seul le Loup blanc peut encore frapper. Un loup seul avec son amour n'a personne à manger.
      due: () => call.panel().targets.length > 0,
      panel(voter) {
        const alive = game.players.alive();
        const [wolf, ...others] = alive.filter((p) => game.isWolf(p));
        // À plusieurs, on ne sait pas qui confirme. Retirer un nom trahirait le couple au reste de la meute.
        // Sur son propre téléphone, chacun a sa liste.
        const actor = voter ?? (others.length ? undefined : wolf);
        const targets = idsOf(alive.filter((p) => !game.isWolf(p) && (!actor || game.mayKill(actor, p))));
        return {
          kind: 'loups', targets: targets.filter((id) => !tied || tied.includes(id)), runoff: tied !== null,
          choice: voter ? game.ballots.choiceOf(voter.id) : null,
          pack: !voter ? [] : alive.filter((p) => p !== voter && game.isWolf(p))
            .map(({ id, name }) => ({ name, choice: game.playerOf(game.ballots.choiceOf(id))?.name ?? null })),
        };
      },
      choose({ target }, voter) {
        if (voter) game.ballots.cast(voter.id, target);
        else game.effects.bite = target;
      },
      close() {
        const pack = game.players.alive().filter((p) => game.isWolf(p));
        met = idsOf(pack);
        const victim = game.playerOf(game.effects.bite);
        const done = split ? 'ne s’est pas mise d’accord' : victim ? 'a attaqué' : 'n’a attaqué personne';
        game.tell(whiteNight(game) ? 'Le tour de la meute est passé.' : `La meute ${done}.`, `La meute (${namesOf(pack)}) ${done}${victim ? ` ${victim.name}` : ''}.`);
      },
      // Comme au village : une égalité ouvre un seul second tour, puis personne n'est mangé.
      tally() {
        const leaders = game.ballots.leaders(call.panel().targets);
        game.ballots.clear();
        split = leaders.length > 1 && !!tied;
        tied = leaders.length > 1 && !tied ? leaders : null;
        if (!tied) game.effects.bite = leaders.length === 1 ? leaders[0]! : null;
        return tied !== null;
      },
    };
    return {
      call,
      notes(player) {
        if (!game.isWolf(player)) return [];
        if (!met.includes(player.id)) return ['Tu rencontreras la meute à son prochain réveil.'];
        const others = game.players.alive().filter((p) => p !== player && met.includes(p.id)).map((p) => p.name);
        return [others.length ? `Ta meute : ${others.join(', ')}.` : 'Tu ne connais aucun autre loup en vie.'];
      },
      // Règle de la boîte : plus un seul villageois. `denouement` arrête plus tôt une partie déjà jouée.
      victory: { rank: 40, winner: (alive) => (alive.every((p) => game.isWolf(p) && !game.isLoner(p)) ? 'loups' : null) },
    };
  },
};
