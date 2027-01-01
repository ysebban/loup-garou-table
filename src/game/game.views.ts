import type { Player } from '../player/player.model.ts';
import type { Game } from './game.core.ts';
import { MAX_HISTORY, MAX_NOTES, type Personal, type PublicTable, type TabletTable } from './game.messages.ts';
import type { DayPhase } from './game.model.ts';
import { nightCalls, nightPanel, phonePanel } from './game.night.ts';

function common(game: Game, code: string) {
  const { state, config } = game;
  return {
    t: 'table' as const, code, expected: config.expected, wolves: config.wolves, roles: [...config.specials], turn: state.turn, night: state.night,
    title: state.title, text: state.text, paused: game.paused, seconds: game.secondsLeft,
    players: game.players.all().map((p) => ({ id: p.id, name: p.name, alive: p.alive, online: p.online, muted: p.alive && game.isMuted(p), voteless: p.alive && !game.mayVote(p) })),
    history: state.history.slice(-MAX_HISTORY).map(({ text, details, named }) =>
      ({ text, details: [...(state.phase === 'ENDED' && named ? named : details)] })),
    human: config.human, electMayor: config.electMayor, mayor: state.mayor, ballot: state.ballot,
    tie: config.tie, sleepwalking: config.sleepwalking,
  };
}

/** Partie commune des écrans de jour. Elle ne lit ni bulletin, ni jeton. */
function dayTable<A extends object>(game: Game, code: string, phase: DayPhase, audience: A) {
  const table = { ...common(game, code), ...audience };
  switch (phase) {
    case 'CARDS': return { ...table, phase, ready: game.players.all().filter((p) => p.ready).length };
    case 'DEBATE': return { ...table, phase, ready: game.players.alive().filter((p) => game.isEager(p)).length };
    case 'VOTE': return { ...table, phase, received: game.ballots.size };
    case 'ENDED': return { ...table, phase, winner: game.state.winner! };
    default: return { ...table, phase };
  }
}

/** Cartes des morts. Celle d'une personne en vie n'y figure jamais. */
const revealed = (game: Game) => game.players.all().filter((p) => !p.alive).map((p) => ({ id: p.id, role: p.role! }));

export const publicTable = (game: Game, code: string, phase: DayPhase): PublicTable =>
  dayTable(game, code, phase, { revealed: revealed(game) });

/** Écran commun : saisie de l'appel en cours la nuit, étape du village et son bouton le jour. */
export function tabletTable(game: Game, code: string): TabletTable {
  const { phase } = game.state;
  if (phase === 'NIGHT') return { ...common(game, code), phase, panel: nightPanel(game) };
  return dayTable(game, code, phase, { next: game.next, revealed: revealed(game) });
}

/** Liens et changement de camp de cette personne. Rien ne le signale ailleurs que sur sa carte. */
export const tiesOf = (game: Game, player: Player) => ({
  partner: game.partnerOf(player)?.name ?? null, model: game.modelOf(player)?.name ?? null,
  turned: player.role !== 'loup-garou' && game.isWolf(player),
  pending: game.rules.some((rule) => rule.pending?.(player)),
  notes: player.alive && !['LOBBY', 'ENDED'].includes(game.state.phase) ? [
    ...(game.state.mayor === player.id ? ['Tu es maire. Ta voix tranche les égalités.'] : []), ...game.rules.flatMap((rule) => rule.notes?.(player) ?? []),
  ].slice(0, MAX_NOTES) : [],
});

/** Écran d'un téléphone. La nuit, il est identique pour tout le monde, sauf si elle s'y joue. */
export function personal(game: Game, code: string, player: Player): Personal {
  const { phase, night, turn } = game.state;
  if (phase === 'NIGHT') {
    const panel = phonePanel(game, player);
    const calls = nightCalls(game);
    if (!panel) return { t: 'personal', table: { phase, night, turn, calls } };
    const { title, players } = common(game, code);
    return { t: 'personal', table: { phase, night, turn, calls, title, players, panel } };
  }
  return {
    t: 'personal', table: publicTable(game, code, phase), role: player.role,
    action: game.actionFor(player), ...tiesOf(game, player),
  };
}
