import assert from 'node:assert/strict';
import { it } from 'node:test';
import { NIGHT_TITLES, STAGES } from '../src/game/game.model.ts';
import { momentOf } from '../web/decor/moments.ts';

const players = [{ online: true }, { online: false }, { online: true }];
const at = (table: object, elapsed?: number) => momentOf({ players, title: '', text: '', ...table } as never, elapsed);

it('décor de nuit : seul l’appel public compte, même si personne ne répond', () => {
  for (const stage of STAGES) {
    for (const kind of ['loups', 'loup-blanc', 'voyante'] as const) {
      const title = NIGHT_TITLES[kind];
      const night = (more = {}) => at({ phase: 'NIGHT', title, panel: { stage, ...more } });
      assert.deepEqual(night(), [kind === 'voyante' ? 'clairiere' : 'meute'], title + stage);
      assert.deepEqual(night({ kind, targets: ['a'] }), night({ kind, targets: ['b', 'c'] }));
      assert.deepEqual(night({ name: 'Ana', role: 'loup-garou' }), night({ name: 'Bob', role: 'villageois' }));
    }
  }
});

it('décor de jour : une fenêtre par téléphone présent, le soir tombe pendant le débat, l’aube suit l’annonce', () => {
  assert.deepEqual(at({ phase: 'LOBBY' }), ['salon', { lit: 2 }]);
  assert.deepEqual(at({ phase: 'DEBATE' }), ['place', { dusk: 0 }]);
  assert.deepEqual(at({ phase: 'DEBATE' }, 120), ['place', { dusk: .5 }]);
  assert.deepEqual(at({ phase: 'DEBATE' }, 3600), ['place', { dusk: 1 }]);
  const calm = at({ phase: 'REPORT', title: 'Aube', text: 'Le village se réveille. Aucune élimination.' });
  assert.notDeepEqual(calm, at({ phase: 'REPORT', title: 'Aube', text: 'Le village se réveille. Hors jeu — Ana.' }));
});
