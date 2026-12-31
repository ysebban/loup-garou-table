import type { Game } from '../game/game.core.ts';
import { type LineId, NAMES_SPOKEN, type NamedLine } from './narration.lines.ts';
import type { Narration } from './narration.messages.ts';

interface Bank { clips(ids: readonly LineId[]): string[] }
interface Names { takes(line: NamedLine, spoken: readonly string[]): string[] | null }

/** Prises qui se disent avec un prénom. Plusieurs morts : une phrase chacun. */
const SPOKEN: Partial<Record<LineId, NamedLine>> = { mayor: 'mayor', outOne: 'outOne', out: 'outOne' };

/** Annonce de l'étape en cours, ou null si la demande arrive trop tard ou pendant une pause. */
export function narrationFor({ state, paused, players }: Game, turn: number, bank: Bank | null, names: Names | null): Narration | null {
  if (turn !== state.turn || paused) return null;
  const people = state.about.map((id) => players.get(id)!.spoken);
  const takes = (id: LineId): string[] => {
    const line = SPOKEN[id];
    // Sans la voix, ou si elle tarde, la prise enregistrée renvoie à l'écran.
    return (line && people.length <= NAMES_SPOKEN && names?.takes(line, people)) || (bank?.clips([id]) ?? []);
  };
  // Dans le salon, la tablette teste la voix avec une vraie réplique.
  const clips = (state.phase === 'LOBBY' ? ['sleep' as const] : state.clips).map(takes);
  // Une annonce à moitié lue serait trompeuse.
  return { t: 'narration', turn, clips: clips.every((clip) => clip.length) ? clips.flat() : [] };
}
