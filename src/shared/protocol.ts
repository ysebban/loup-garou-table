import { Type, count, text } from './schema.ts';

/** À augmenter dès qu'un ancien onglet ne peut plus dialoguer avec le serveur. */
export const PROTOCOL = 14;

export const Version = Type.Literal(PROTOCOL);
export const RoomCode = text(8, 1);
export const Token = text(64, 1);
export const PlayerId = text(32, 1);
export const PlayerName = text(20, 1);
export const Turn = count(1_000_000);
