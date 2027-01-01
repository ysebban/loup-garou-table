import assert from 'node:assert/strict';
import { it } from 'node:test';
import { cardsLeft } from '../web/game/deck.ts';

it('cartes encore en jeu : le paquet moins les morts, et les deux cartes écartées du Voleur', () => {
  const census = { expected: 8, wolves: 2, roles: ['voyante' as const, 'sorciere' as const] };
  const dead = (...roles: ('loup-garou' | 'voyante' | 'villageois')[]) => roles.map((role, i) => ({ id: `p${i}`, role }));
  assert.deepEqual(cardsLeft({ ...census, revealed: [] }), [['loup-garou', 2], ['voyante', 1], ['sorciere', 1], ['villageois', 4]]);
  assert.deepEqual(cardsLeft({ ...census, revealed: dead('voyante', 'villageois', 'loup-garou') }), [['loup-garou', 1], ['sorciere', 1], ['villageois', 3]]);
  assert.deepEqual(cardsLeft({ expected: 4, wolves: 1, roles: ['voleur'], revealed: [] }), [['loup-garou', 1], ['voleur', 1], ['villageois', 4]]);
});
