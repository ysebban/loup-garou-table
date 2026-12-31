import { rolloutServer } from './transport/rollout.ts';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { type EditionFactory, tableEdition } from './edition.ts';
import { voiceClient } from './narration/voice.client.ts';
import { baseUrl } from './room/room.link.ts';

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const log = (...details: unknown[]) => console.log(new Date().toISOString(), ...details);

let edition: EditionFactory = tableEdition;
let pagesDir = root('dist/table');
let page = '/mj';

if (!existsSync(pagesDir)) {
  console.error('Pages absentes. Lancez d’abord : npm run build');
  process.exit(1);
}
const manifest = root('release.json');
const release = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')).release : 'dev';
const publicUrl = process.env.PUBLIC_URL || null;
const app = createApp({
  pagesDir, publicUrl, release, edition, log,
  speak: process.env.VOICE_URL ? voiceClient(process.env.VOICE_URL, log) : null,
  narrationDirs: [root('narration-private'), root('narration')],
});
// Only the public Kubernetes Deployment supplies this value.
const image = process.env.TABLE_IMAGE_DIGEST;
if (image) {
  if (!/^sha256:[0-9a-f]{64}$/.test(image)) throw new Error('Empreinte invalide');
  rolloutServer(app.rooms, image).listen(3002, '0.0.0.0');
}
const port = await app.listen(Number(process.env.PORT) || 3001, process.env.HOST || '0.0.0.0');
console.log(`Loup-Garou ${release}, tablette : http://localhost:${port}${page}`);
console.log(`Tablette sur le même Wi-Fi : ${baseUrl({ host: '', secure: false, port, publicUrl })}${page}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    log(`${signal} : arrêt. ${app.rooms.size} table(s) perdue(s), rien n’est conservé.`);
    void app.close().then(() => process.exit(0));
  });
}
