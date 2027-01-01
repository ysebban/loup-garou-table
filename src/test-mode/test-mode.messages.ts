import { type Static, Type, nullable, strict, text } from '../shared/schema.ts';
import { PlayerId, Token, Turn, Version } from '../shared/protocol.ts';
import { RoleName, TabletTable } from '../game/game.messages.ts';
import { LIMITS, STAGES } from '../game/game.model.ts';
import { GameSetup } from '../room/room.messages.ts';

/** Ouvre une table de test. `key` : clé du lien secret. */
export const CreateTest = strict({ t: Type.Literal('create_test'), v: Version, key: text(100), config: GameSetup });
export type CreateTest = Static<typeof CreateTest>;

const Stage = nullable(Type.Enum([...STAGES]));
/**
 * `fill` : des robots prennent les places libres. `expire` : le délai en cours se termine tout de suite.
 * `take` et `give` : on joue à la place d'un robot, puis on lui rend la main.
 */
export const Drive = Type.Union([
  strict({ t: Type.Literal('drive'), turn: Turn, stage: Stage, kind: Type.Enum(['fill', 'expire']) }),
  strict({ t: Type.Literal('drive'), kind: Type.Enum(['take', 'give']), id: PlayerId }),
]);
export type Drive = Static<typeof Drive>;

/** Le jeton ouvre l'écran d'un robot, seulement tant qu'on joue à sa place. Celui d'une vraie personne n'est jamais envoyé. */
const Robot = strict({ id: PlayerId, token: nullable(Token), role: nullable(RoleName) });

/** Enveloppe distincte de `table` : les rôles ne peuvent pas partir vers une tablette ordinaire. */
export const TestTable = strict({
  /** Stade réel de la nuit. Si elle se joue au téléphone, `table` ne le montre pas. */
  t: Type.Literal('test_table'), stage: Stage, table: TabletTable, robots: Type.Array(Robot, { maxItems: LIMITS.maxPlayers }),
});
export type TestTable = Static<typeof TestTable>;
