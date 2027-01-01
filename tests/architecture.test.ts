import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
/** Un import de type disparaît à l'exécution : il ne crée ni dépendance chargée, ni cycle. */
const sources = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
  .map((file) => {
    const text = readFileSync(join(root, 'src', file), 'utf8');
    const imports = [...text.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)]
      .map(([, target]) => (target!.startsWith('.') ? normalize(join(dirname(file), target!)) : target!));
    const loaded = [...text.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'(\.[^']+)'/gm)]
      .map(([, target]) => normalize(join(dirname(file), target!)));
    return { file, text, imports, loaded };
  });
const layer = (pattern: RegExp) => sources.filter(({ file }) => pattern.test(file));

describe('Dépendances entre modules', () => {
  // node:crypto reste permis : tirages et comparaison en temps constant, sans entrée ni sortie.
  it('les règles ignorent le réseau, le disque et les bibliothèques', () => {
    // Tout `game/` compte, sauf ses routes : un nouveau fichier de règle est contrôlé quel que soit son nom.
    let rules = [...layer(/\.(core|model|setup|lines)\.ts$/), ...layer(/^game\/(?!.*\.(core|model|setup|routes)\.ts$)/)];
    assert.ok(rules.length >= 20);
    for (const { file, imports } of rules) {
      for (const target of imports) {
        assert.ok(!/^(node:(?!crypto$)|ws$|qrcode$|typebox)/.test(target) && !target.startsWith('transport/') && !target.endsWith('.routes.ts'),
          `${file} dépend de ${target}`);
      }
    }
  });

  it('une règle ne connaît ni les autres, ni les écrans, ni la narration', () => {
    const modules = layer(/^game\/rules\/.*\.rule\.ts$/);
    assert.ok(modules.length >= 8);
    for (const { file, imports } of modules) {
      for (const target of imports) {
        assert.ok(/^(game\/rules\/rule|game\/game\.(model|catalog)|player\/player\.(model|repository)|shared\/(errors|random))\.ts$/.test(target), `${file} dépend de ${target}`);
      }
    }
  });

  it('aucun cycle de chargement', () => {
    const graph = new Map(sources.map(({ file, loaded }) => [file, loaded]));
    const done = new Set<string>();
    const visit = (file: string, path: readonly string[]): void => {
      assert.ok(!path.includes(file), `cycle : ${[...path, file].join(' → ')}`);
      if (done.has(file)) return;
      for (const target of graph.get(file) ?? []) visit(target, [...path, file]);
      done.add(file);
    };
    for (const file of graph.keys()) visit(file, []);
  });

  it('les contrats partagés avec le navigateur n’importent rien du serveur', () => {
    for (const { file, imports } of [...layer(/\.(messages|model|lines)\.ts$/), ...layer(/^(shared\/|channels)/)]) {
      if (file === 'shared/random.ts' || file === 'room/room.model.ts') continue;
      for (const target of imports) {
        assert.ok(/(\.messages|\.lines|\.model|^shared\/\w+)\.ts$|^typebox/.test(target), `${file} dépend de ${target}`);
      }
    }
  });


  it('le Chaos ne voit pas la saisie de nuit, n’envoie rien et n’écoute les gestes qu’en un seul endroit', () => {
    const web = readdirSync(join(root, 'web'), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts'))
      .map((file) => ({ file, text: readFileSync(join(root, 'web', file), 'utf8') }));
    const chaos = web.filter(({ file }) => /^narration\/chaos/.test(file));
    assert.ok(chaos.length >= 8);
    for (const { file, text } of chaos) {
      assert.doesNotMatch(text, /NightPanel|night\.view|\.panel\b|\bsend\(|link\.ts/, file);
      // Les gestes n'entrent que par un fichier, dont les écouteurs sont retirés la nuit.
      if (!file.endsWith('chaos/touch.ts')) assert.doesNotMatch(text, /addEventListener|pointer(down|move|up)/, file);
    }
    // Seule la page de la tablette le charge : rien n'arrive sur les téléphones.
    for (const { file, text } of web) {
      if (/narration\/chaos/.test(text)) assert.equal(file, 'tablet/tablet.page.ts');
    }
  });

  it('aucune écriture sur disque dans le serveur', () => {
    for (const { file, text } of sources) {
      assert.ok(!/writeFile|appendFile|createWriteStream|mkdir|node:sqlite|localStorage/.test(text), file);
    }
  });
});
