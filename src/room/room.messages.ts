import { type Static, Type, count, strict, text } from '../shared/schema.ts';
import { RoomCode, Token, Version } from '../shared/protocol.ts';
import { LIMITS, SPECIAL_ROLES, TIE_RULES } from '../game/game.model.ts';

export const GameSetup = strict({
  expected: count(LIMITS.maxPlayers, LIMITS.minPlayers),
  wolves: count(LIMITS.maxPlayers, 1),
  roles: Type.Array(Type.Enum([...SPECIAL_ROLES]), { maxItems: SPECIAL_ROLES.length, uniqueItems: true }),
  tie: Type.Enum([...TIE_RULES]),
  human: Type.Boolean(), electMayor: Type.Boolean(),
  reveal: Type.Boolean(), sleepwalking: Type.Boolean(),
});
export type GameSetup = Static<typeof GameSetup>;

export const Create = strict({ t: Type.Literal('create'), v: Version, config: GameSetup });
export const Watch = strict({ t: Type.Literal('watch'), v: Version, code: RoomCode, tabletKey: Token });

export const Display = strict({
  t: Type.Literal('display'),
  code: RoomCode,
  tabletKey: Token,
  joinUrl: text(500, 1),
  qr: Type.String({ pattern: '^data:image/png;base64,', maxLength: 200_000 }),
});
export type Display = Static<typeof Display>;
