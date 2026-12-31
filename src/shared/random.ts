import { randomBytes, randomInt } from 'node:crypto';

export const randomId = (bytes: number): string => randomBytes(bytes).toString('base64url');

/** Nombre dans [0, 1[ issu du générateur cryptographique. */
export const secureRandom = (): number => randomInt(2 ** 32) / 2 ** 32;

/** Code lu à voix haute : ni I, ni O, ni 0, ni 1. */
export function roomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(randomBytes(4), (byte) => alphabet[byte % alphabet.length]).join('');
}

export function shuffle<T>(list: T[], random: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}
