import { readFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.license': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json', '.m4a': 'audio/mp4',
};

/** Trop nombreux pour rester en mémoire : ils sont relus à chaque demande. */
const ON_DEMAND = ['.m4a'];

export interface StaticFile { read(): Buffer | Promise<Buffer>; readonly type: string; readonly cache: string }

/** Fichiers construits, chargés une fois, sauf les prises de voix. Une adresse absente de cette table n'existe pas : aucun accès au disque. */
export class StaticRepository {
  readonly #byPath = new Map<string, StaticFile>();

  static load(directory: string): StaticRepository {
    const files = new StaticRepository();
    for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      const type = TYPES[extname(entry.name)];
      if (!entry.isFile()) continue;
      const file = join(entry.parentPath, entry.name);
      if (!type) throw new Error(`Type de fichier non prévu : ${file}`);
      const path = `/${relative(directory, file).replaceAll(sep, '/')}`;
      // Les noms sous /assets/ contiennent une empreinte du contenu.
      const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
      const body = ON_DEMAND.includes(extname(entry.name)) ? null : readFileSync(file);
      files.#byPath.set(path, { read: () => body ?? readFile(file), type, cache });
    }
    return files;
  }

  get(path: string): StaticFile | undefined { return this.#byPath.get(path); }
}
