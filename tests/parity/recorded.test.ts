// Parties jouées par l'ancien moteur (commit 61acb7d), rejouées par le cœur actuel. La partie 106 est d'origine.
// Un changement de règle voulu se réenregistre avec tests/parity/record.ts, qui garde le début intact :
// - protocole 3, partie 112 : la Voyante morte n'est plus appelée, puis la meute ne gagne plus à parité ;
// - protocole 4, parties avec Cupidon : reconnaissance des amoureux la première nuit ;
// - protocole 14, parties 7 et 106 : un téléphone absent ne suspend plus la distribution ;
// - protocole 21 : texte du dernier écran ;
// - morts annoncés dans l'ordre des places, parties 96, 105, 107 et 108 : mêmes commandes, seules les empreintes changent.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { type RecordedGame, RECORDED, digest } from '../support/recorded.ts';
import { Table } from '../support/table.ts';

describe('Parties de référence', () => {
  for (const { seed, setup, winner, steps } of JSON.parse(readFileSync(RECORDED, 'utf8')) as RecordedGame[]) {
    it(`partie ${seed}, ${setup.expected} joueurs, ${winner}`, () => {
      const table = new Table(Object.assign({ human: false, electMayor: false, sleepwalking: false, phones: false }, setup), seed);
      for (const [i, [command, expected]] of steps.entries()) {
        const { title } = table.room.game.state;
        const result = table.run(command);
        assert.equal(digest(result), expected, `commande ${i} ${JSON.stringify(command)} pendant « ${title} »\n${result}`);
      }
      assert.equal(table.room.game.state.winner, winner);
    });
  }
});
