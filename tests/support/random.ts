import { NIGHT_CHOICES, SPECIAL_ROLES } from '../../src/game/game.model.ts';
import type { GameSetup } from '../../src/room/room.messages.ts';
import type { Command, Table } from './table.ts';

export function randomSetup(random: () => number): GameSetup {
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  // Petite table où tout le monde peut mourir la même nuit, et où un couple mixte peut gagner.
  if (random() < 0.2) {
    return { expected: 3, wolves: 1, roles: ['cupidon', 'sorciere'], tie: 'none', human: false, electMayor: false, sleepwalking: false, phones: false };
  }
  for (;;) {
    const setup: GameSetup = {
      expected: 3 + Math.floor(random() ** 2 * 9), wolves: 1 + Math.floor(random() * 3),
      roles: SPECIAL_ROLES.filter(() => random() < 0.55), tie: pick(['runoff', 'none']), human: false, electMayor: false, sleepwalking: false, phones: false,
    };
    const pack = setup.wolves + (setup.roles.includes('loup-blanc') ? 1 : 0);
    if (setup.wolves + setup.roles.length <= setup.expected && pack * 2 < setup.expected) return setup;
  }
}

/** Commande souvent utile, parfois absurde, périmée ou interdite. */
export function randomCommand(random: () => number, table: Table, expected: number): Command {
  const seat = () => {
    const alive = table.room.players.all().flatMap((p, i) => (p.alive ? [i] : []));
    return random() < 0.9 && alive.length ? alive[Math.floor(random() * alive.length)]! : Math.floor(random() * expected);
  };
  const late = random() < 0.03 ? 1 : 0;
  const roll = random();
  if (roll < 0.04) return { do: random() < 0.5 ? 'gone' : 'tabletGone', seat: seat() } as Command;
  if (roll < 0.12) return random() < 0.4 ? { do: 'tablet' } : { do: 'back', seat: seat() };
  if (roll < 0.17) return { do: 'late', ms: Math.floor(random() * 35_000) };
  if (roll < 0.24) return { do: 'wait', ms: Math.floor(random() * 40_000) };
  const { game, players, tablet } = table.room;
  const missing = players.all().findIndex((p) => p.connection === null);
  if (random() < 0.4) {
    if (tablet === null) return { do: 'tablet' };
    if (missing >= 0) return { do: 'back', seat: missing };
  }
  const { phase, current, hunter } = game.state;
  if (phase === 'NIGHT') {
    const kind = random() < 0.1 ? NIGHT_CHOICES[Math.floor(random() * NIGHT_CHOICES.length)]! : current!.step;
    const { stage } = current!;
    if (stage === 'calling') return { do: 'night', message: { kind: 'spoken', late } };
    if (stage === 'waiting') return { do: 'night', message: { kind: 'wake', late } };
    if (stage === 'vision') return { do: 'night', message: { kind: 'hide', late } };
    if (stage !== 'acting' || kind === 'sleep' || kind === 'bond' || kind === 'dawn') return { do: 'wait', ms: 8000 };
    if (kind === 'cupidon') return { do: 'night', message: { kind, target: seat(), second: seat(), late } };
    if (kind === 'chien-loup') return { do: 'night', message: { kind, camp: random() < 0.5 ? 'village' : 'loups', late } };
    if (kind === 'voleur') return { do: 'night', message: { kind, card: ([0, 1, null] as const)[Math.floor(random() * 3)]!, late } };
    if (kind === 'loup-blanc') return { do: 'night', message: { kind, target: random() < 0.2 ? null : seat(), late } };
    if (kind === 'renard') return { do: 'night', message: { kind, targets: [seat(), seat(), seat()], late } };
    if (kind === 'sorciere') {
      return { do: 'night', message: { kind, save: random() < 0.4, target: random() < 0.4 ? seat() : null, late } };
    }
    return { do: 'night', message: { kind, target: seat(), late } };
  }
  const kind = phase === 'CARDS' ? 'ready' : phase === 'HUNTER' ? 'hunter' : phase === 'VOTE' ? 'vote' : null;
  if (game.next && random() < (phase === 'VOTE' ? 0.05 : 0.9)) return { do: 'advance', late };
  if (!kind || random() < 0.05) return { do: 'wait', ms: 15_000 };
  const actor = phase === 'HUNTER' && random() < 0.8 ? players.all().findIndex((p) => p.id === hunter) : seat();
  if (kind === 'vote' && random() < 0.1) return { do: 'act', seat: actor, message: { kind: 'pass', late } };
  return { do: 'act', seat: actor, message: kind === 'ready' ? { kind, late } : { kind, target: seat(), late } };
}
