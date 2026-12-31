import { type Static, Type, strict } from '../shared/schema.ts';
import { Turn } from '../shared/protocol.ts';

/** 4 Mio au plus, soit 5,6 millions de caractères en base64. */
export const Clip = Type.String({ pattern: '^data:audio/(mpeg|wav|mp4|webm);base64,', maxLength: 5_700_000 });

export const Narrate = strict({ t: Type.Literal('narrate'), turn: Turn });

export const Narration = strict({
  t: Type.Literal('narration'),
  turn: Turn,
  // Vide si une prise manque : l'annonce reste lisible à l'écran.
  clips: Type.Array(Clip, { maxItems: 10 }),
});
export type Narration = Static<typeof Narration>;
