// Construit les pages d'une ou de toutes les éditions : node scripts/build.ts [édition…]
import { fileURLToPath } from 'node:url';
import { type Plugin, build } from 'vite';
import { chaosBank } from './chaos-bank.ts';

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** Adresses relatives : le mode test sert les mêmes fichiers sous /admin/. */
const EDITIONS: Record<string, { base: string; pages: string[] }> = {
  table: { base: './', pages: ['table.html', 'player.html'] },
};

/** Aucun schéma n'utilise `format`. Ses expressions régulières empêcheraient les anciens Safari de lire la page. */
const withoutFormats = {
  name: 'sans-formats',
  enforce: 'pre' as const,
  load: (id: string) => (/typebox\/build\/format\/index\.mjs$/.test(id) ? "export const Format = { Test() { throw new Error('Format non pris en charge.'); } };" : null),
};

/** Répliques du Chaos : `chaos.json`, et chaque prise sous une adresse à empreinte. */
const chaos: Plugin = {
  name: 'chaos',
  generateBundle() {
    const bank = chaosBank(root('narration/chaos'), (name, source) => this.getFileName(this.emitFile({ type: 'asset', name, source })));
    this.emitFile({ type: 'asset', fileName: 'chaos.json', source: JSON.stringify(bank) });
  },
};

export async function buildPages(edition: string, outDir = root(`dist/${edition}`)): Promise<void> {
  const settings = EDITIONS[edition];
  if (!settings) throw new Error(`Édition inconnue : ${edition}`);
  await build({
    root: root('web'),
    base: settings.base,
    configFile: false,
    publicDir: 'licenses',
    logLevel: 'warn',
    plugins: [withoutFormats, chaos],
    build: {
      // iOS 15 : des téléphones d'invités s'y sont arrêtés.
      target: 'safari15.4',
      outDir,
      emptyOutDir: true,
      // La politique de sécurité n'admet que des fichiers du site.
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
      rolldownOptions: { input: settings.pages.map((page) => root(`web/${page}`)) },
    },
  });
}

if (import.meta.main) {
  const wanted = process.argv.slice(2);
  await Promise.all((wanted.length ? wanted : Object.keys(EDITIONS)).map((edition) => buildPages(edition)));
}
