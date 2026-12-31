import { type RuleModule, withRole } from './rule.ts';

/** Elle espionne à ses risques : aucune protection ne la couvre. Rien ne le signale à l'écran. */
export const petiteFille: RuleModule = {
  id: 'petite-fille',
  active: withRole('petite-fille'),
  create: () => ({ exposes: ({ role }) => role === 'petite-fille' }),
};
