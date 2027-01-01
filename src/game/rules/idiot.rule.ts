import { type RuleModule, withRole } from './rule.ts';

/** Le village l'épargne une fois. Il reste en jeu et peut débattre, sans vote ni mairie. */
export const idiot: RuleModule = {
  id: 'idiot',
  active: withRole('idiot'),
  create() {
    let pardoned: string | null = null;
    return {
      pardons({ id, role, name }) {
        if (role !== 'idiot' || pardoned) return undefined;
        pardoned = id;
        return { line: 'idiot', text: `${name} est l’Idiot du village. Le village l’épargne, mais lui retire son droit de vote.` };
      },
      notes: ({ id, role }) => (role !== 'idiot' ? [] : [id === pardoned ? 'Le village t’a déjà épargné. Tu ne votes plus.' : 'Le village peut encore t’épargner une fois.']),
      disenfranchises: ({ id }) => id === pardoned,
    };
  },
};
