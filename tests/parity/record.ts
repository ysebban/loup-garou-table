// Après un changement de règle voulu : node tests/parity/record.ts
// Garde chaque partie jusqu'au premier écran différent, puis la rejoue au hasard jusqu'à la même issue.
import { readFileSync, writeFileSync } from 'node:fs';
import { randomCommand } from '../support/random.ts';
import { RECORDED, type RecordedGame, digest } from '../support/recorded.ts';
import { type Command, Table, seeded } from '../support/table.ts';

const MAX_STEPS = 400;
const ATTEMPTS = 300;
const games = JSON.parse(readFileSync(RECORDED, 'utf8')) as RecordedGame[];

function kept({ seed, setup, steps }: RecordedGame): number {
  const table = new Table(Object.assign({ human: false, electMayor: false, sleepwalking: false, phones: false }, setup), seed);
  const changed = steps.findIndex(([command, expected]) => digest(table.run(command)) !== expected);
  return changed < 0 ? steps.length : changed;
}

function replay(game: RecordedGame, prefix: readonly Command[], attempt: number): RecordedGame['steps'] | null {
  const table = new Table(Object.assign({ human: false, electMayor: false, sleepwalking: false, phones: false }, game.setup), game.seed);
  const random = seeded(game.seed * 1000 + attempt);
  const steps: RecordedGame['steps'] = prefix.map((command) => [command, digest(table.run(command))]);
  while (table.room.game.state.phase !== 'ENDED' && steps.length < MAX_STEPS) {
    const command = randomCommand(random, table, game.setup.expected);
    steps.push([command, digest(table.run(command))]);
  }
  return table.room.game.state.winner === game.winner ? steps : null;
}

for (const game of games) {
  const count = kept(game);
  if (count === game.steps.length) continue;
  let steps: RecordedGame['steps'] | null = null;
  let start = count + 1;
  // Une règle nouvelle peut rendre l'issue impossible depuis ce point : on repart alors d'un peu plus tôt.
  while (!steps && start > 0) {
    const prefix = game.steps.slice(0, --start).map(([command]) => command);
    for (let attempt = 0; !steps && attempt < ATTEMPTS; attempt++) steps = replay(game, prefix, attempt);
  }
  if (!steps) throw new Error(`Partie ${game.seed} : issue « ${game.winner} » introuvable.`);
  game.steps = steps;
  console.log(`Partie ${game.seed} : rejouée depuis la commande ${start}, ${steps.length} commandes, ${game.winner}.`);
}
writeFileSync(RECORDED, `[\n${games.map((game) => JSON.stringify(game)).join(',\n')}\n]\n`);
