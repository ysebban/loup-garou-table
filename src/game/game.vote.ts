import { LINES } from '../narration/narration.lines.ts';
import { idsOf, namesOf } from '../player/player.repository.ts';
import type { Game } from './game.core.ts';
import { type GameState, REPORT_TITLES } from './game.model.ts';

const named = (game: Game, ids: readonly string[]) => namesOf(ids.map((id) => game.playerOf(id)!));

export function openElection(game: Game): void {
  openVote(game, idsOf(game.players.alive().filter((p) => game.mayVote(p))), false, 'election');
}

export function openVote(game: Game, candidates: readonly string[], runoff: boolean,
  ballot: GameState['ballot'] = 'verdict'): void {
  game.ballots.clear();
  Object.assign(game.state, { candidates: [...candidates], runoff, ballot });
  const list = runoff ? `En lice — ${named(game, candidates)}. ` : '';
  if (ballot === 'election') {
    game.enter('VOTE', runoff ? 'Mairie · second tour' : 'Élection du maire',
      list + 'Élisez le maire sur votre téléphone. Sa voix départagera les égalités du jour.', 0, ['election']);
  } else if (ballot === 'decision') {
    game.enter('VOTE', 'Le maire tranche',
      `Égalité entre ${named(game, candidates)}. ${game.playerOf(game.state.mayor)!.name}, confirme ton verdict sur ton téléphone.`, 0, ['decision']);
  } else {
    game.enter('VOTE', runoff ? 'Second tour' : 'Le vote du village', list + LINES.vote, 0, ['vote']);
  }
}

/** Qui a voté pour qui, une fois le scrutin clos : d'abord les voix de la personne en tête, puis les abstentions. */
function castBallots(game: Game, ranking: readonly string[]): string[] {
  const rank = (choice: string | null) => (choice ? ranking.indexOf(choice) : ranking.length);
  return game.voters().map((voter) => ({ voter, choice: game.ballots.choiceOf(voter.id) }))
    .sort((a, b) => rank(a.choice) - rank(b.choice))
    .map(({ voter, choice }) => (choice ? `${voter.name} → ${named(game, [choice])}` : `${voter.name} s’abstient`));
}

export function closeVote(game: Game): void {
  const { state, ballots, config } = game;
  const election = state.ballot === 'election';
  const decision = state.ballot === 'decision';
  const scores = state.candidates
    .map((id) => ({ id, votes: ballots.countFor(id) }))
    .sort((a, b) => b.votes - a.votes);
  state.leaders = ballots.leaders(state.candidates);
  const tally = scores.filter((s) => s.votes).map((s) => `${named(game, [s.id])} · ${s.votes}`).join('   /   ');
  const missing = game.voters().length - ballots.votes;
  const label = election ? 'mairie' : decision ? 'décision du maire' : state.runoff ? 'second tour' : 'vote';
  game.record(
    `${game.stamp('Jour')} · ${label}${election && state.runoff ? ' · second tour' : ''} — ${tally || 'aucune voix'} · Abstentions ${missing}`,
    castBallots(game, scores.map(({ id }) => id)));
  ballots.clear();
  if (state.leaders.length > 1) {
    if (!election && state.mayor) return openVote(game, state.leaders, false, 'decision');
    if (!state.runoff && (election || config.tie === 'runoff')) {
      game.enter('TIE', REPORT_TITLES.tie, `Nouveau vote entre ${named(game, state.leaders)}.`, 0, ['tie']);
      return;
    }
  }
  if (election) {
    state.mayor = state.leaders.length === 1 ? state.leaders[0]! : null;
    const result = state.mayor ? `${named(game, [state.mayor])} devient maire.` : 'Pas de maire aujourd’hui.';
    game.record(result);
    game.debate({ text: result, line: state.mayor ? 'mayor' : 'noMayor' });
    return;
  }
  state.afterDeaths = 'NIGHT';
  if (!state.leaders.length) game.casualties([], decision ? REPORT_TITLES.mayorBlank : REPORT_TITLES.blank);
  else if (state.leaders.length === 1) game.condemn(state.leaders[0]!);
  else game.casualties([], REPORT_TITLES.tie);
}
