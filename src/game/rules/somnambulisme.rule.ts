import type { Role } from '../game.model.ts';
import type { RuleModule } from './rule.ts';

/** Option sans carte. La Voyante parle en dormant : au matin, le village apprend le rôle vu, jamais de qui. */
export const somnambulisme: RuleModule = {
  id: 'somnambulisme',
  active: ({ sleepwalking }) => sleepwalking,
  create() {
    let dream: Role | null = null;
    return {
      dusk() { dream = null; },
      saw({ role }) { dream = role; },
      morning: () => (dream && dream !== 'voyante' ? [{ line: `dream-${dream}` }] : []),
    };
  },
};
