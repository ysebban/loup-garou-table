import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { release } from '../scripts/release.ts';
import { PROTOCOL } from '../src/shared/protocol.ts';
import { Client, V, setup } from './support/client.ts';

const COMMIT = 'a'.repeat(40);

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, 'close');
  return port;
}

async function prepare(t: TestContext, edition: string): Promise<string> {
  const directory = mkdtempSync(join(tmpdir(), 'lg-livraison-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  await release(edition, directory, COMMIT);
  symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), join(directory, 'node_modules'));
  return directory;
}

/** Démarre la livraison avec la commande du déploiement. */
async function start(t: TestContext, cwd: string, env: Record<string, string> = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd, env: { PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1', ...env }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill('SIGKILL'));
  let output = '';
  child.stdout.setEncoding('utf8').on('data', (text) => { output += text; });
  const exited = once(child, 'exit');
  while (!output.includes('Tablette sur le même Wi-Fi')) await Promise.race([once(child.stdout, 'data'), exited.then(([code]) => assert.fail(`arrêt ${code}`))]);
  return { child, exited, url: `http://127.0.0.1:${port}`, output: () => output };
}

describe('Livraison', () => {
  it('jeu public : même commande de démarrage, version visible, arrêt propre', async (t) => {
    const directory = await prepare(t, 'table');
    const env: Record<string, string> = { PUBLIC_URL: 'https://jeu.test' };
    const { child, exited, url, output } = await start(t, directory, env);
    assert.deepEqual(await (await fetch(`${url}/health`)).json(), {
      ok: true, games: 0, protocol: PROTOCOL, release: `${JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')).version}-${COMMIT.slice(0, 12)}`,
    });
    const page = await (await fetch(url)).text();
    assert.match(page, /Loup-Garou · Table du village/);
    for (const [, asset] of page.matchAll(/(?:src|href)="\.(\/assets\/[^"]+)"/g)) {
      const file = await fetch(url + asset);
      assert.equal(file.status, 200, asset);
      if (asset!.endsWith('.js')) assert.doesNotMatch(await file.text(), /\(\?<[!=]|static\s*\{/, 'illisible sur iOS 15');
    }
    assert.equal((await fetch(`${url}/admin`)).status, 404);
    const tablet = await Client.open(Number(new URL(url).port), 'tablet');
    const { joinUrl, code } = await tablet.ok({ t: 'create', ...V, config: setup }, 'display');
    assert.equal(joinUrl, `https://jeu.test/join?code=${code}`);
    child.kill('SIGTERM');
    assert.equal(await tablet.closed, 1012);
    assert.deepEqual(await exited, [0, null]);
    assert.match(output(), /SIGTERM : arrêt\. 1 table/);
  });


  it('mode test : même livraison, sous /admin/, avec une clé obligatoire en ligne', async (t) => {
    const directory = await prepare(t, 'table');
    const { url } = await start(t, directory, { TEST_MODE: '1', TEST_KEY_SHA256: 'aucune' });
    assert.match(await (await fetch(`${url}/admin/`)).text(), /Loup-Garou · Table du village/);
    assert.equal((await fetch(url)).status, 404);
    for (const env of [{}, { PUBLIC_URL: 'https://jeu.test', TEST_KEY_SHA256: 'aucune' }]) {
      const refused = spawn(process.execPath, ['server/index.js'], {
        cwd: directory, env: { PATH: process.env.PATH, TEST_MODE: '1', ...env }, stdio: 'ignore',
      });
      assert.notEqual((await once(refused, 'exit'))[0], 0);
    }
  });

  it('refuse d’écraser un dossier déjà rempli', async (t) => {
    const directory = await prepare(t, 'table');
    await assert.rejects(release('table', directory, COMMIT), /non vide/);
  });
});
