// Prépare le dossier à livrer : node scripts/release.ts <édition> <dossier vide>
// Il ne reste qu'à y lancer `npm ci --omit=dev --ignore-scripts`, puis `node server/index.js`.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICE, VOICES } from '../src/narration/narration.lines.ts';
import { PROTOCOL } from '../src/shared/protocol.ts';
import { buildPages } from './build.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Commit livré : celui fourni par l'empaqueteur, ou celui du dépôt s'il n'a aucune modification. */
function sourceCommit(): string {
  const given = process.env.RELEASE_COMMIT;
  if (given) {
    if (!/^[0-9a-f]{40}$/.test(given)) throw new Error('RELEASE_COMMIT doit être un commit complet.');
    return given;
  }
  const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain')) throw new Error('Dépôt modifié : livrer un commit propre.');
  return git('rev-parse', 'HEAD');
}

export async function release(edition: string, directory: string, commit: string): Promise<void> {
  if (existsSync(directory) && readdirSync(directory).length) throw new Error(`Dossier non vide : ${directory}`);
  mkdirSync(join(directory, 'server'), { recursive: true });
  await buildPages(edition, join(directory, 'dist', edition));
  cpSync(join(ROOT, 'src'), join(directory, 'src'), { recursive: true, filter: (path) => !path.endsWith('.test.ts') });
  // Les prises du Chaos sont déjà dans les pages construites, et le jeu n'a qu'une voix.
  const left = ['chaos', ...VOICES.filter((voice) => voice !== VOICE)].map((name) => join(ROOT, 'narration', name));
  for (const path of ['narration', 'package.json', 'package-lock.json']) {
    cpSync(join(ROOT, path), join(directory, path), { recursive: true, filter: (from) => !left.includes(from) });
  }
  // Même commande de démarrage que les versions précédentes : le déploiement n'a pas à changer.
  writeFileSync(join(directory, 'server/index.js'), "import '../src/main.ts';\n");
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  writeFileSync(join(directory, 'release.json'), `${JSON.stringify({
    release: `${version}-${commit.slice(0, 12)}`, version, commit, protocol: PROTOCOL, edition,
  }, null, 2)}\n`);
}

if (import.meta.main) {
  const [edition, directory] = process.argv.slice(2);
  if (!edition || !directory) {
    console.error('Usage : node scripts/release.ts <édition> <dossier vide>');
    process.exit(1);
  }
  await release(edition, resolve(directory), sourceCommit());
}
