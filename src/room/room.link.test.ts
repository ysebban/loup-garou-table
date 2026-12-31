import assert from 'node:assert/strict';
import { it } from 'node:test';
import { baseUrl } from './room.link.ts';

it('adresse du QR : publique, sinon celle de la tablette, jamais localhost', () => {
  const origin = { host: 'maison.local:3001', secure: false, port: 3001, publicUrl: null };
  assert.equal(baseUrl({ ...origin, publicUrl: 'https://jeu.test/' }), 'https://jeu.test');
  assert.equal(baseUrl(origin), 'http://maison.local:3001');
  assert.equal(baseUrl({ ...origin, secure: true }), 'https://maison.local:3001');
  for (const host of ['localhost:3001', '127.0.0.1:3001', '[::1]:3001', '']) {
    // Sans réseau, « localhost » reste le seul repli possible, avec le port d'écoute.
    assert.match(baseUrl({ ...origin, host, port: 4000 }), /^http:\/\/(\d+\.\d+\.\d+\.\d+|localhost):4000$/, host);
    assert.doesNotMatch(baseUrl({ ...origin, host }), /127\.|::1/, host);
  }
});
