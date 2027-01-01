import { Clip } from '../narration/narration.messages.ts';
import { type Static, Type, nullable, strict, text } from '../shared/schema.ts';
import { ClaimNumber, PlayerId, PlayerName, RoomCode, Token, Version } from '../shared/protocol.ts';

export const SPOKEN_LENGTH = 30;

const join = { t: Type.Literal('join'), v: Version, code: RoomCode };

/** Première arrivée avec un prénom, ou reprise de sa place avec le jeton reçu. */
export const Join = Type.Union([
  strict({ ...join, name: text(100) }),
  strict({ ...join, token: Token }),
]);
export type Join = Static<typeof Join>;

export const Joined = strict({
  t: Type.Literal('joined'), code: RoomCode, id: PlayerId, token: Token, name: PlayerName,
});
export type Joined = Static<typeof Joined>;

/** Place tenue par ce pseudo : la tablette doit d'abord accepter ce navigateur. */
export const Claiming = strict({ t: Type.Literal('claiming'), claim: ClaimNumber });

/** Autre écriture de son prénom, pour la voix seulement. */
export const Say = strict({ t: Type.Literal('say'), spoken: text(SPOKEN_LENGTH, 1) });

export type Say = Static<typeof Say>;

/** Son prénom dit par Estelle, à écouter sur ce téléphone. `clip` est null si la voix n'a pas répondu. */
export const NameTake = strict({ t: Type.Literal('name_take'), spoken: text(SPOKEN_LENGTH, 1), clip: nullable(Clip) });
export type NameTake = Static<typeof NameTake>;
