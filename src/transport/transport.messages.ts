import { type Static, Type, strict, text } from '../shared/schema.ts';
import { ERROR_CODES } from '../shared/errors.ts';

export const Ping = strict({ t: Type.Literal('ping') });
export const Pong = strict({ t: Type.Literal('pong') });

export const ErrorMessage = strict({
  t: Type.Literal('error'), code: Type.Enum([...ERROR_CODES]), message: text(300, 1),
});
export type ErrorMessage = Static<typeof ErrorMessage>;
