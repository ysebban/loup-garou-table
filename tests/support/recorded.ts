import { createHash } from 'node:crypto';
import type { Winner } from '../../src/game/game.model.ts';
import type { GameSetup } from '../../src/room/room.messages.ts';
import type { Command } from './table.ts';

export interface RecordedGame {
  seed: number;
  /** `reveal` : réglage disparu, les cartes des morts étaient parfois secrètes. */
  setup: GameSetup & { reveal: boolean };
  winner: Winner;
  steps: [Command, string][];
}
export const RECORDED = new URL('../parity/recorded/games.json', import.meta.url);

/** Un refus reste lisible. Les écrans envoyés sont résumés : leur contenu exact est comparé par empreinte. */
export const digest = (result: string): string =>
  !result || result.startsWith('refus') ? result : createHash('sha256').update(result).digest('base64url').slice(0, 16);
