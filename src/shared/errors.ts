export const ERROR_CODES = [
  'BAD_JSON', 'BAD_MESSAGE', 'BAD_VERSION', 'BAD_TYPE', 'INTERNAL',
  'ALREADY_BOUND', 'NOT_BOUND', 'NO_GAME', 'FULL', 'DENIED',
  'BAD_CONFIG', 'TOO_MANY_ROLES', 'TOO_MANY_WOLVES',
  'NOT_DISPLAY', 'NOT_PLAYER', 'BAD_TOKEN', 'STARTED', 'BAD_NAME', 'NAME_TAKEN', 'REFUSED', 'REMOVED',
  'STALE', 'PAUSED', 'FORBIDDEN', 'BAD_TARGET', 'BAD_POTION', 'BAD_PLAYER',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Refus attendu. Son message est montré tel quel à la personne concernée. */
export class GameError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function check(ok: unknown, code: ErrorCode, message: string): asserts ok {
  if (!ok) throw new GameError(code, message);
}
