import { Type, count, text } from './schema.ts';

/** À augmenter dès qu'un ancien onglet ne peut plus dialoguer avec le serveur. */
export const PROTOCOL = 21;

/** Code de fermeture envoyé par une page que l'on ferme ou que l'on quitte. */
export const PAGE_CLOSED = 4001;

export const Version = Type.Literal(PROTOCOL);
export const RoomCode = text(8, 1);
export const Token = text(64, 1);
export const PlayerId = text(32, 1);
export const PlayerName = text(20, 1);
export const Turn = count(1_000_000);
/** Numéro d'une demande de place, le même sur la tablette et le téléphone. Un accord ne vaut que pour lui. */
export const ClaimNumber = count(Number.MAX_SAFE_INTEGER);
