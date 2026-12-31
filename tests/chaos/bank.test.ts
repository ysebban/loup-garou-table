import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chaosBank, secondsOf } from '../../scripts/chaos-bank.ts';
import { holds } from '../../web/narration/chaos/moment.ts';
import { WRITTEN } from '../support/chaos.ts';
import { temporary } from '../support/client.ts';

const path = (file: string) => fileURLToPath(new URL(`../../${file}`, import.meta.url));
const code = ['moment', 'plan', 'director', 'reactions', 'secrets'].map((name) => readFileSync(path(`web/narration/chaos/${name}.ts`), 'utf8')).join('\n');
/** Conditions que la vue publique ne permet pas de poser. Leurs répliques restent muettes. */
const LATER = /^(plus_tard_en_debat|annonce:abstentions|loups:1)$/;

describe('Banque du Chaos', () => {
  it('identifiants uniques, catégories connues, suites sans trou', () => {
    const { repliques, categories } = WRITTEN;
    assert.equal(new Set(repliques.map(({ id }) => id)).size, repliques.length);
    const known = new Map(categories.map((category) => [category.id, category]));
    const suites = new Map<string, number[]>();
    for (const { id, categorie, contextes, suite } of repliques) {
      assert.ok(contextes.every((c) => known.get(categorie)?.contextes.includes(c)), id);
      if (suite) suites.set(`${categorie}/${suite.id}`, [...suites.get(`${categorie}/${suite.id}`) ?? [], suite.ordre]);
    }
    for (const [suite, orders] of suites) assert.deepEqual(orders.sort((a, b) => a - b), orders.map((_, i) => i + 1), suite);
  });

  it('chaque condition est comprise par le lecteur, ou attendue plus tard', () => {
    const facts = { flags: new Set<string>(), numbers: { nuit: 5, joueurs: 50, heure: 25, parties: 50 }, names: new Set<string>(), heard: () => true };
    for (const condition of new Set(WRITTEN.repliques.flatMap(({ conditions }) => conditions))) {
      const [name = ''] = condition.split(':');
      const known = holds(condition, facts) || ['nuit', 'joueurs', 'heure', 'parties'].includes(name) || code.includes(`'${condition}'`)
        || code.includes(`${name}:\${`) || (name.startsWith('serie_') && code.includes('`serie_${')) || /^(carte|vers):/.test(condition) || LATER.test(condition);
      assert.ok(known, condition);
    }
  });

  it('chaque catégorie de la banque est appelée quelque part', () => {
    const callers = ['plan', 'reactions', 'secrets', 'touch', 'director'].map((name) => readFileSync(path(`web/narration/chaos/${name}.ts`), 'utf8')).join('') + readFileSync(path('web/narration/chaos.ts'), 'utf8');
    for (const { id } of WRITTEN.categories) {
      if (id.startsWith('aparte-') || ['abstention', 'voix-changee'].includes(id)) continue; // nommés d'après le rôle ; bilan que la tablette ne reçoit pas ; le jeu n'a qu'une voix
      assert.match(callers, new RegExp(`['" ]${id}['" :]|\\b${id}: \\[`), id);
    }
  });

  it('chaque catégorie citée par le calendrier existe, et toutes celles de la nuit y sont', () => {
    const known = new Set(WRITTEN.categories.map(({ id }) => id));
    const plan = readFileSync(path('web/narration/chaos/plan.ts'), 'utf8');
    const quoted = [...plan.matchAll(/'([a-z]+(?:-[a-z]+)*)'/g)].map(([, id]) => id!).filter((id) => !['sleep', 'dawn', 'bond'].includes(id));
    for (const id of quoted) assert.ok(known.has(id), id);
    for (const { id, contextes } of WRITTEN.categories) if (contextes.includes('NIGHT:creneau')) assert.ok(quoted.includes(id), id);
  });

  it('la nuit, aucune réplique ne donne un ordre aux personnes levées ni ne parle de leur geste', () => {
    for (const { id, texte, contextes } of WRITTEN.repliques) {
      if (contextes.some((c) => c.startsWith('NIGHT'))) assert.doesNotMatch(texte, /rendors-toi|rendormez-vous|réveille-toi|réveillez-vous|personne n’est venu|quelqu’un est venu/i, id);
    }
  });

  it('seules les répliques enregistrées sont servies, avec leur vraie durée et sans leur texte', () => {
    const directory = temporary();
    copyFileSync(path('narration/chaos/repliques.json'), join(directory, 'repliques.json'));
    const served = () => chaosBank(directory, (name) => `assets/${name}`);
    assert.deepEqual(served().lines, []);
    mkdirSync(join(directory, 'estelle'));
    copyFileSync(path('narration/estelle/day.m4a'), join(directory, 'estelle', 'cartes-001.m4a'));
    const bank = served();
    assert.equal(bank.lines.length, 1);
    const { url, seconds } = bank.lines[0]!.takes.estelle!;
    assert.equal(url, 'assets/estelle-cartes-001.m4a');
    assert.ok(seconds > 0.8 && seconds < 3, String(seconds));
    assert.ok(!JSON.stringify(bank).includes(WRITTEN.repliques.find(({ id }) => id === 'cartes-001')!.texte));
    const duet = WRITTEN.repliques.find(({ voix }) => voix === 'pierre')!.categorie;
    for (const { id } of WRITTEN.repliques.filter(({ categorie }) => categorie === duet)) copyFileSync(path('narration/estelle/day.m4a'), join(directory, 'estelle', `${id}.m4a`));
    assert.equal(served().lines.length, 1, 'une scène à deux voix n’est jamais jouée à moitié');
    writeFileSync(join(directory, 'estelle', 'inconnue.m4a'), '');
    assert.throws(served, /sans réplique/);
    assert.throws(() => secondsOf(Buffer.from('vide')), /Durée absente/);
  });
});
