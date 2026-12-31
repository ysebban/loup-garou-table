import { Compile } from 'typebox/compile';
import type { Static, TSchema } from './schema.ts';

export interface Validated<S extends TSchema> {
  check(value: unknown): value is Static<S>;
  /** Chemins fautifs seulement. La valeur n'est jamais rendue : elle peut contenir un rôle ou un jeton. */
  paths(value: unknown): string[];
}

/** Variantes d'une union, à plat, pour désigner l'erreur dans la seule variante visée. */
const variants = (schema: TSchema): TSchema[] =>
  'anyOf' in schema && Array.isArray(schema.anyOf) ? schema.anyOf.flatMap(variants) : [schema];

export function validator<S extends TSchema>(schema: S): Validated<S> {
  const compiled = Compile(schema);
  return {
    check: (value): value is Static<S> => compiled.Check(value),
    paths(value) {
      const attempts = variants(schema).map((v) => [...new Set(Compile(v).Errors(value).map((e) => e.instancePath || '/'))]);
      return attempts.reduce((best, paths) => (paths.length < best.length ? paths : best)).slice(0, 5);
    },
  };
}
