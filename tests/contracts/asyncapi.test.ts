import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Parser } from '@asyncapi/parser';
import { contractFile, documents, render } from '../../scripts/asyncapi.ts';

describe('AsyncAPI', () => {
  for (const [name, document] of Object.entries(documents)) {
    it(`${name} : à jour et valide`, async () => {
      const file = readFileSync(contractFile(name), 'utf8');
      assert.equal(file, render(document), 'lancer npm run contracts');
      const { document: parsed, diagnostics } = await new Parser().parse(file);
      assert.deepEqual(diagnostics.filter((d) => d.severity === 0).map((d) => `${d.path.join('.')} ${d.message}`), []);
      assert.ok(parsed);
    });
  }
});
