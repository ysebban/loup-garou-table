import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { pages } from '../../tests/support/client.ts';
import { StaticRepository } from './static.repository.ts';

it('ne connaît que les fichiers construits, et ne met en cache que ceux qui portent une empreinte', async () => {
  const directory = pages(['table.html']);
  mkdirSync(join(directory, 'assets'));
  writeFileSync(join(directory, 'assets', 'a-123.js'), 'code');
  symlinkSync('/etc/hosts', join(directory, 'lien.html'));
  const files = StaticRepository.load(`${directory}/`);
  assert.equal(files.get('/table.html')?.cache, 'no-cache');
  assert.match(files.get('/assets/a-123.js')!.cache, /immutable/);
  for (const path of ['/lien.html', '/', '/assets/../table.html']) assert.equal(files.get(path), undefined, path);
  // Une prise est relue à chaque demande ; le reste est gardé en mémoire.
  for (const name of ['a-1.m4a', 'a-1.webp']) writeFileSync(join(directory, 'assets', name), 'avant');
  const loaded = StaticRepository.load(directory);
  for (const name of ['a-1.m4a', 'a-1.webp']) writeFileSync(join(directory, 'assets', name), 'après');
  assert.equal(String(await loaded.get('/assets/a-1.m4a')!.read()), 'après');
  assert.equal(String(await loaded.get('/assets/a-1.webp')!.read()), 'avant');
  writeFileSync(join(directory, 'note.txt'), 'texte');
  assert.throws(() => StaticRepository.load(directory), /non prévu/);
});
