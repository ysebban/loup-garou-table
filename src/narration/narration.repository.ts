import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Log } from '../transport/connection.ts';
import { LINE_IDS, type LineId, VOICE } from './narration.lines.ts';

const FORMATS = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', webm: 'audio/webm' };
const MAX_BYTES = 4 * 1024 * 1024;

/** Premier format utilisable pour ce nom de fichier sans extension. */
function read(path: string): string | undefined {
  for (const [extension, mime] of Object.entries(FORMATS)) {
    const file = `${path}.${extension}`;
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat?.isFile() && stat.size && stat.size <= MAX_BYTES) return `data:${mime};base64,${readFileSync(file, 'base64')}`;
  }
  return undefined;
}

/** Prises de voix chargées au démarrage, communes à toutes les tables. Aucun chemin ne vient d'un client. */
export class NarrationRepository {
  readonly #takes = new Map<LineId, string>();

  /**
   * Chaque prise vient du dossier de la voix, sinon de la racine.
   * Rend null si le dossier n'existe pas : les annonces se lisent alors à l'écran.
   */
  static load(directory: string, log: Log): NarrationRepository | null {
    if (!existsSync(directory)) return null;
    const bank = new NarrationRepository();
    const missing: string[] = [];
    for (const id of LINE_IDS) {
      const take = read(join(directory, VOICE, id)) ?? read(join(directory, id));
      if (take) bank.#takes.set(id, take);
      else missing.push(id);
    }
    log(`Narration serveur, ${bank.#takes.size} prises.`,
      missing.length ? `Répliques manquantes — ${missing.join(', ')}` : 'Banque complète.');
    return bank;
  }

  /** Toutes les prises demandées, ou rien : une annonce à moitié lue serait trompeuse. */
  clips(ids: readonly LineId[]): string[] {
    const found = ids.map((id) => this.#takes.get(id)).filter((clip) => clip !== undefined);
    return found.length === ids.length ? found : [];
  }
}
