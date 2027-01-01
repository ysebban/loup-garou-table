import assert from 'node:assert/strict';
import { it } from 'node:test';
import { SPECIAL_ROLES } from '../../src/game/game.model.ts';
import { tabletTable } from '../../src/game/game.views.ts';
import { sealed, shelf, stageDirector, useClock, wait, written } from '../support/chaos.ts';
import { randomCommand } from '../support/random.ts';
import { Table, seeded } from '../support/table.ts';

it('Chaos : vingt vraies parties, sans jamais lire la saisie de nuit ni parler hors de propos', () => {
  useClock();
  const store = shelf();
  const categories = new Map<string, number>();
  let winners = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const random = seeded(seed);
    const expected = SPECIAL_ROLES.length + 3;
    const table = new Table({ expected, wolves: 3, roles: [...SPECIAL_ROLES], tie: 'runoff', human: false, electMayor: seed % 2 === 0, sleepwalking: true, phones: false }, seed);
    const { director, stage } = stageDirector({ store, seed });
    table.run({ do: 'tablet' });
    let turn = 0;
    const look = () => {
      const { game, code, tablet } = table.room;
      if (tablet === null) return director.stop();
      const seen = tabletTable(game, code);
      const from = stage.played.length;
      director.moment(sealed(seen));
      if (seen.turn !== turn && seen.phase !== 'LOBBY' && !seen.paused) {
        turn = seen.turn;
        wait(2);
        director.free(turn, seen.seconds);
      }
      const elapsed = 1 + Math.floor(random() * 6);
      wait(elapsed);
      for (const { id } of stage.played.slice(from)) {
        const line = written(id);
        categories.set(line.categorie, (categories.get(line.categorie) ?? 0) + 1);
        assert.ok(line.contextes.some((c) => c.startsWith(seen.phase)), `${id} pendant ${seen.phase} « ${seen.title} »`);
        if (line.conditions.includes('premier_jour')) assert.equal(seen.night, 0);
        if (line.conditions.includes('nuit:1-et-plus')) assert.ok(seen.night > 0, id);
      }
    };
    for (let seat = 0; seat < expected; seat++) { table.run({ do: 'join', seat, name: `Joueur${seat}` }); look(); }
    for (let i = 0; i < 1500 && table.room.game.state.phase !== 'ENDED'; i++) { table.run(randomCommand(random, table, expected)); look(); }
    look();
    wait(300);
    if (table.room.game.state.winner) winners++;
  }
  assert.ok(winners > 14, `${winners} parties finies`);
  if (process.env.VOIR) console.log([...categories].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join('\n'));
  for (const id of ['salon-arrivee', 'cartes', 'coucher', 'premiere-heure', 'nuit-village', 'aube-un-mort', 'songe', 'marionnette', 'premier-jour', 'premier-vote',
    'debat-ouverture', 'vote-ouverture', 'vote-fin', 'egalite', 'mairie-election', 'mairie-elue', 'idiot-gracie', 'chasseur-attente', 'aparte-voleur', 'aparte-loup-blanc']) {
    assert.ok(categories.has(id), id);
  }
});
