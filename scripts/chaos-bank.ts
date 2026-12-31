import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { VOICE, type Voice } from '../src/narration/narration.lines.ts';
import type { BankData, Category, Line, Loud, Settings } from '../web/narration/chaos/bank.ts';

/** Partie lue de `narration/chaos/repliques.json`. Le reste du fichier sert à l'écriture et à l'enregistrement. */
interface Script {
  reglages: { intensites: Record<Loud, { creneau_nuit_s: [number, number]; evenement_probabilite: number; repos_jour_s: number; reactions_max_par_debat: number; rare_toutes_les: number; legendaire_une_partie_sur: number }> };
  categories: { id: string; file: string; tirage: Category['draw'] }[];
  repliques: {
    id: string; categorie: string; contextes: string[]; conditions: string[]; intensites: Loud[];
    rarete: Line['rarity']; suite?: { id: string; ordre: number }; voix?: Voice;
  }[];
}

/** Durée d'un fichier MPEG-4, en secondes, lue dans son en-tête `mvhd`. */
export function secondsOf(file: Buffer): number {
  const at = file.indexOf('mvhd');
  if (at < 0) throw new Error('Durée absente.');
  const wide = file[at + 4] === 1;
  const scale = file.readUInt32BE(at + (wide ? 24 : 16));
  return (wide ? Number(file.readBigUInt64BE(at + 28)) : file.readUInt32BE(at + 20)) / scale;
}

const settings = (script: Script, level: Loud): Settings => {
  const chosen = script.reglages.intensites[level];
  return {
    night: chosen.creneau_nuit_s, event: chosen.evenement_probabilite, rest: chosen.repos_jour_s, reactions: chosen.reactions_max_par_debat, rareEvery: chosen.rare_toutes_les, legendaryOneIn: chosen.legendaire_une_partie_sur,
  };
};

/** Banque servie à la tablette : les répliques qui ont au moins une prise, sans leur texte. `publish` rend l'adresse d'une prise. */
export function chaosBank(directory: string, publish: (name: string, source: Buffer) => string): BankData {
  const script = JSON.parse(readFileSync(join(directory, 'repliques.json'), 'utf8')) as Script;
  // Une scène à deux voix n'a pas de sens avec une seule : aucune de ses phrases n'est servie.
  const duets = new Set(script.repliques.filter(({ voix }) => voix && voix !== VOICE).map(({ categorie }) => categorie));
  const known = new Map(script.repliques.map(({ id, categorie }) => [id, categorie]));
  const takes = new Map<string, Line['takes']>();
  const folder = join(directory, VOICE);
  for (const file of existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.m4a')).sort() : []) {
    const id = basename(file, '.m4a');
    const category = known.get(id);
    if (category === undefined) throw new Error(`Prise sans réplique : ${VOICE}/${file}`);
    if (duets.has(category)) continue;
    const source = readFileSync(join(folder, file));
    const seconds = Math.round(secondsOf(source) * 100) / 100;
    takes.set(id, { [VOICE]: { url: publish(`${VOICE}-${file}`, source), seconds } });
  }
  const recorded = script.repliques.filter(({ id }) => takes.has(id));
  const used = new Set(recorded.map(({ categorie }) => categorie));
  return {
    settings: { modere: settings(script, 'modere'), chaos: settings(script, 'chaos') },
    categories: script.categories.filter(({ id }) => used.has(id)).map(({ id, file, tirage }) => ({ id, file, draw: tirage })),
    lines: recorded.map((line) => ({
      id: line.id, category: line.categorie, contexts: line.contextes, conditions: line.conditions, levels: line.intensites, rarity: line.rarete,
      ...(line.suite && { suite: { id: line.suite.id, order: line.suite.ordre } }), ...(line.voix && { voice: line.voix }),
      takes: takes.get(line.id)!,
    })),
  };
}
