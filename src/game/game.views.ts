import type { Player } from '../player/player.model.ts';
import type { Game } from './game.core.ts';
import { MAX_HISTORY, type Personal, type PublicTable, type TabletTable } from './game.messages.ts';
import type { DayPhase } from './game.model.ts';
import { nightPanel } from './game.night.ts';

function common(game: Game, code: string) {
  const { state, config } = game;
  return {
    t: 'table' as const, code, expected: config.expected, turn: state.turn, night: state.night,
    title: state.title, text: state.text, paused: game.paused, seconds: game.secondsLeft,
    players: game.players.all().map((p) => ({ id: p.id, name: p.name, alive: p.alive, online: p.online, muted: p.alive && game.isMuted(p), voteless: p.alive && !game.mayVote(p) })),
    history: state.history.slice(-MAX_HISTORY),
    human: config.human, electMayor: config.electMayor, mayor: state.mayor, ballot: state.ballot,
    tie: config.tie, sleepwalking: config.sleepwalking,
  };
}

/** Partie commune des écrans de jour. Elle ne lit ni rôle, ni bulletin, ni jeton. */
function dayTable<A extends object>(game: Game, code: string, phase: DayPhase, audience: A) {
  const table = { ...common(game, code), ...audience };
  switch (phase) {
    case 'CARDS': return { ...table, phase, ready: game.players.all().filter((p) => p.ready).length };
    case 'VOTE': return { ...table, phase, received: game.ballots.size };
    case 'ENDED': return { ...table, phase, winner: game.state.winner! };
    default: return { ...table, phase };
  }
}

export const publicTable = (game: Game, code: string, phase: DayPhase): PublicTable =>
  dayTable(game, code, phase, { reveal: game.config.reveal });

/** Écran commun : saisie de l'appel en cours la nuit, cartes des morts le jour si l'option est active. */
export function tabletTable(game: Game, code: string): TabletTable {
  const { phase } = game.state;
  const { next, config: { reveal } } = game;
  if (phase === 'NIGHT') return { ...common(game, code), reveal, phase, panel: nightPanel(game) };
  if (!reveal) return dayTable(game, code, phase, { next, reveal, revealed: [] });
  const dead = game.players.all().filter((p) => !p.alive);
  return dayTable(game, code, phase, { next, reveal, revealed: dead.map((p) => ({ id: p.id, role: p.role! })) });
}

/** Liens et changement de camp de cette personne. Rien ne le signale ailleurs que sur sa carte. */
export const tiesOf = (game: Game, player: Player) => ({
  partner: game.partnerOf(player)?.name ?? null, model: game.modelOf(player)?.name ?? null,
  turned: player.role !== 'loup-garou' && game.isWolf(player),
});

/** Écran d'un téléphone. La nuit, il est identique pour tout le monde. */
export function personal(game: Game, code: string, player: Player): Personal {
  const { phase, night, turn } = game.state;
  if (phase === 'NIGHT') return { t: 'personal', table: { phase, night, turn } };
  return {
    t: 'personal', table: publicTable(game, code, phase), role: player.role,
    action: game.actionFor(player), ...tiesOf(game, player),
  };
}
