import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as channels from '../../src/channels.ts';
import { DAY_PHASES, NIGHT_CHOICES, STAGES } from '../../src/game/game.model.ts';
import type { TSchema } from '../../src/shared/schema.ts';
import { validator } from '../../src/shared/validate.ts';
import { samples } from './samples.ts';

type Json = Record<string, unknown>;
const cases = Object.entries(samples).map(([name, { schema, samples: list }]) => ({
  name, schema: schema as TSchema, list: list as Json[],
}));

/** Rend chaque objet imbriqué d'un message, avec la fonction qui le modifie dans une copie. */
function* objects(value: unknown, path: (string | number)[] = []): Generator<(string | number)[]> {
  if (Array.isArray(value)) for (const [i, v] of value.entries()) yield* objects(v, [...path, i]);
  else if (value && typeof value === 'object') {
    yield path;
    for (const [k, v] of Object.entries(value)) yield* objects(v, [...path, k]);
  }
}
function altered(message: Json, path: (string | number)[], change: (target: Json) => void): Json {
  const copy = structuredClone(message);
  change(path.reduce<any>((node, key) => node[key], copy));
  return copy;
}

describe('Contrats', () => {
  it('chaque message du catalogue a un exemple', () => {
    const listed = [channels.fromTablet, channels.fromPlayer, channels.toTablet, channels.toPlayer].flatMap(Object.keys);
    for (const name of listed) assert.ok(name in samples, name);
  });

  for (const { name, schema, list } of cases) {
    const { check } = validator(schema);
    it(`${name} : exemples valides, champ absent, inconnu ou mal typé refusés`, () => {
      for (const message of list) {
        assert.ok(check(message), JSON.stringify(message));
        for (const path of objects(message)) {
          const where = `${name} /${path.join('/')}`;
          assert.ok(!check(altered(message, path, (o) => { o.intrus = 1; })), `champ inconnu : ${where}`);
          const keys = Object.keys(path.reduce<any>((node, key) => node[key], message));
          for (const key of keys) {
            assert.ok(!check(altered(message, path, (o) => { delete o[key]; })), `absent : ${where}/${key}`);
            assert.ok(!check(altered(message, path, (o) => { o[key] = { faux: true }; })), `type : ${where}/${key}`);
          }
        }
      }
    });
    it(`${name} : schéma fermé, tout est requis et borné`, () => {
      (function walk(node: any, at: string): void {
        if (Array.isArray(node)) return node.forEach((n, i) => walk(n, `${at}/${i}`));
        if (!node || typeof node !== 'object') return;
        if (node.type === 'object') {
          assert.equal(node.additionalProperties, false, at);
          assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort(), at);
        }
        if (node.type === 'string' && !('const' in node) && !node.enum) assert.ok(node.maxLength > 0, `chaîne sans limite ${at}`);
        if (node.type === 'array') assert.ok(node.maxItems >= 0, `tableau sans limite ${at}`);
        if (['number', 'integer'].includes(node.type) && !('const' in node) && !node.enum) {
          assert.ok('minimum' in node && 'maximum' in node, `nombre sans bornes ${at}`);
        }
        for (const [k, v] of Object.entries(node)) if (k !== 'const' && k !== 'enum') walk(v, `${at}/${k}`);
      })(schema, name);
    });
  }

  it('chaque étape, commande et écran prévu par un schéma a un exemple', () => {
    const DISCRIMINANTS = ['t', 'phase', 'kind', 'stage'];
    const EXPECTED: Record<string, readonly string[]> = {
      TabletTable: [...DAY_PHASES, 'NIGHT', ...STAGES, ...NIGHT_CHOICES],
      Personal: [...DAY_PHASES, 'NIGHT', 'ready', 'vote', 'hunter'],
      NightInput: ['spoken', 'wake', 'hide', ...NIGHT_CHOICES],
      Act: ['ready', 'pass', 'vote', 'hunter'],
    };
    for (const { name, schema, list } of cases) {
      const allowed = new Set<string>();
      (function walk(node: any): void {
        if (!node || typeof node !== 'object') return;
        for (const key of DISCRIMINANTS) {
          const field = node.properties?.[key];
          for (const value of field?.enum ?? (field && 'const' in field ? [field.const] : [])) allowed.add(value);
        }
        Object.values(node).forEach(walk);
      })(schema);
      const shown = new Set<string>();
      (function walk(node: any): void {
        if (!node || typeof node !== 'object') return;
        for (const key of DISCRIMINANTS) if (typeof node[key] === 'string') shown.add(node[key]);
        Object.values(node).forEach(walk);
      })(list);
      assert.deepEqual([...allowed].filter((v) => !shown.has(v)), [], `${name} : sans exemple`);
      assert.deepEqual((EXPECTED[name] ?? []).filter((v) => !allowed.has(v)), [], `${name} : absent du schéma`);
    }
  });

  it('une carte révélée est refusée si la table garde les morts secrets', () => {
    const { check } = validator(channels.TabletChannel);
    const revealing = samples.TabletTable.samples.find((s) => 'revealed' in s && s.revealed.length)!;
    assert.ok(check(revealing));
    assert.ok(!check({ ...revealing, reveal: false }));
  });

  it('les chemins d’erreur ne contiennent jamais la valeur', () => {
    const [tablet] = samples.TabletTable.samples;
    const paths = validator(channels.TabletChannel).paths({ ...tablet, role: 'loup-garou' });
    assert.deepEqual(paths.sort(), ['/', '/role']);
    assert.ok(!paths.join().includes('loup-garou'));
  });


  it('une vue de tablette ou un panneau nocturne ne passe pas sur le canal des joueurs', () => {
    const { check } = validator(channels.PlayerChannel);
    for (const table of samples.TabletTable.samples) assert.ok(!check(table));
    assert.ok(!check({ t: 'personal', table: { phase: 'NIGHT', night: 1, turn: 8 }, role: 'voyante' }));
  });
});
