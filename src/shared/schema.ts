import Type, { type Static, type TProperties, type TSchema } from 'typebox';

export { Type };
export type { Static, TProperties, TSchema };

/** Objet fermé : tous les champs sont requis, aucun autre n'est admis. */
export const strict = <P extends TProperties>(properties: P) =>
  Type.Object(properties, { additionalProperties: false });

export const nullable = <S extends TSchema>(schema: S) => Type.Union([schema, Type.Null()]);

export const count = (maximum: number, minimum = 0) => Type.Integer({ minimum, maximum });
export const text = (maxLength: number, minLength = 0) => Type.String({ minLength, maxLength });
