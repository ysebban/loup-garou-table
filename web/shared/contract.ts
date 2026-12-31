import { Check } from 'typebox/value';
import type { Static, TSchema } from '../../src/shared/schema.ts';

export interface Contract<M> { check(value: unknown): value is M }

/** Vérification sans code généré : la politique de sécurité de la page interdit `new Function`. */
export const contract = <S extends TSchema>(schema: S): Contract<Static<S>> => ({
  check: (value): value is Static<S> => Check(schema, value),
});
