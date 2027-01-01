import { type Static, Type, count, strict, text } from '../shared/schema.ts';
import { ClaimNumber, PlayerId, PlayerName, RoomCode, Token, Version } from '../shared/protocol.ts';
import { LIMITS, SPECIAL_ROLES, TIE_RULES } from '../game/game.model.ts';

/** Effectifs d'une partie : ce qui se change encore au salon. */
const census = {
  expected: count(LIMITS.maxPlayers, LIMITS.minPlayers),
  wolves: count(LIMITS.maxPlayers, 1),
  roles: Type.Array(Type.Enum([...SPECIAL_ROLES]), { maxItems: SPECIAL_ROLES.length, uniqueItems: true }),
};
/** Change les effectifs avant la distribution. Le code et le QR restent les mêmes. */
export const Compose = strict({ t: Type.Literal('compose'), ...census });
export type Census = Omit<Static<typeof Compose>, 't'>;
/** Libère une place du salon. */
export const Remove = strict({ t: Type.Literal('remove'), id: PlayerId });

export const GameSetup = strict({
  ...census,
  tie: Type.Enum([...TIE_RULES]),
  human: Type.Boolean(), electMayor: Type.Boolean(),
  sleepwalking: Type.Boolean(), phones: Type.Boolean(),
});
export type GameSetup = Static<typeof GameSetup>;

export const Create = strict({ t: Type.Literal('create'), v: Version, config: GameSetup });
export const Watch = strict({ t: Type.Literal('watch'), v: Version, code: RoomCode, tabletKey: Token });

/** Réponse à une demande de place. */
export const Admit = strict({ t: Type.Literal('admit'), id: PlayerId, claim: ClaimNumber, accept: Type.Boolean() });

/** Places demandées depuis un autre navigateur. */
export const Claims = strict({
  t: Type.Literal('claims'), seats: Type.Array(strict({ id: PlayerId, claim: ClaimNumber, name: PlayerName }), { maxItems: LIMITS.maxPlayers }),
});
export type Claims = Static<typeof Claims>;

export const Display = strict({
  t: Type.Literal('display'),
  code: RoomCode,
  tabletKey: Token,
  joinUrl: text(500, 1),
  qr: Type.String({ pattern: '^data:image/png;base64,', maxLength: 200_000 }),
});
export type Display = Static<typeof Display>;
