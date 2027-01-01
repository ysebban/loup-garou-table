import type { TabletTable } from '../../../src/game/game.messages.ts';
import { NIGHT_TITLES, type NightStep, REPORT_TITLES } from '../../../src/game/game.model.ts';
import { LINES } from '../../../src/narration/narration.lines.ts';

/**
 * Vue publique, sans la saisie de nuit ni le texte de l'étape. Le Chaos ne reçoit que ce type :
 * rien de ce qu'il dit ne peut dépendre de ce que quelqu'un fait devant l'écran.
 */
export type Seen<T = TabletTable> = T extends unknown ? Omit<T, 'panel' | 'text'> : never;

/** Ce qui est vrai pour tout le monde à cet instant. */
export interface Facts {
  readonly flags: ReadonlySet<string>;
  readonly numbers: Readonly<Record<string, number>>;
  readonly names: ReadonlySet<string>;
  heard(id: string): boolean;
}

export interface Moment {
  readonly table: Seen;
  /** Étape publique, dans les mots de la banque : « REPORT:aube », « VOTE:second_tour »… */
  readonly context: string;
  /** Appel de nuit en cours, et appel précédent s'il y en a eu un. */
  readonly step: NightStep | null;
  readonly previous: NightStep | null;
  readonly flags: ReadonlySet<string>;
}

const REPORTS: Record<string, { context: string; flag: string }> = {
  [REPORT_TITLES.shot]: { context: 'REPORT:tir', flag: 'annonce:tir' },
  [REPORT_TITLES.dusk]: { context: 'REPORT:crepuscule', flag: 'annonce:rouille' },
  [REPORT_TITLES.tie]: { context: 'REPORT:egalite', flag: 'annonce:egalite' },
  [REPORT_TITLES.blank]: { context: 'REPORT:aucune_voix', flag: 'annonce:aucune_voix' },
  [REPORT_TITLES.mayorBlank]: { context: 'REPORT:maire_abstention', flag: 'annonce:maire_abstention' },
};
const DREAMS = Object.entries(LINES).filter(([id]) => id.startsWith('dream-')).map(([, text]) => text);
const STEPS = new Map(Object.entries(NIGHT_TITLES).map(([step, title]) => [title as string, step as NightStep]));

/** Compare deux vues publiques successives. Il retient l'appel précédent et ce que l'aube a annoncé. */
export class Watch {
  #last: Seen | null = null;
  #step: NightStep | null = null;
  #dawn: ReadonlySet<string> = new Set();

  see(table: Seen): Moment {
    const last = this.#last?.code === table.code ? this.#last : null;
    const same = last?.turn === table.turn;
    this.#last = table;
    const flags = new Set<string>();
    const add = (when: boolean, flag: string) => { if (when) flags.add(flag); };
    /** Personnes dont une mention publique vient d'apparaître. */
    const newly = (field: 'muted' | 'voteless') => last !== null && table.players.some((p) => p[field] && !last.players.find(({ id }) => id === p.id)?.[field]);
    let context: string = table.phase;
    let step: NightStep | null = null;
    let previous: NightStep | null = null;

    switch (table.phase) {
      case 'LOBBY':
        add(last !== null && table.players.length > last.players.length, 'evenement:arrivee');
        break;
      case 'CARDS':
        add(last?.phase === 'LOBBY', 'evenement:table_complete');
        break;
      case 'NIGHT':
        step = STEPS.get(table.title) ?? null;
        context = step === 'sleep' ? 'NIGHT:coucher' : step === 'dawn' ? 'NIGHT:repos_aube' : 'NIGHT:creneau';
        // Une vue de plus pendant le même appel : quelqu'un a touché l'écran, ce qui ne regarde pas le Chaos.
        previous = same ? null : this.#step;
        if (previous && previous !== 'sleep' && previous !== 'bond') flags.add(`appel_precedent:${previous}`);
        add(step !== 'loup-blanc', 'appel_en_cours:sauf-loup-blanc');
        if (!same) this.#step = step;
        break;
      case 'REPORT': {
        const dead = last ? last.players.filter(({ alive, id }) => alive && !table.players.find((p) => p.id === id)?.alive).length : null;
        const report = REPORTS[table.title];
        if (report) {
          context = report.context;
          flags.add(report.flag);
        } else if (table.title === REPORT_TITLES.verdict) {
          const pardoned = newly('voteless');
          context = pardoned ? 'REPORT:grace' : 'REPORT:verdict';
          add(pardoned, 'annonce:idiot');
          add(!!dead, 'annonce:elimination');
        } else {
          context = 'REPORT:aube';
          add(dead === 0, 'annonce:aucune_elimination');
          add(dead === 1, 'annonce:un_mort');
          add(dead !== null && dead > 1, 'annonce:plusieurs_morts');
          const puppet = newly('muted');
          const dream = DREAMS.some((text) => table.history.some((past) => past.text === `${REPORT_TITLES.dawn} ${table.night} · ${text}`));
          flags.add(puppet ? 'annonce:marionnette' : 'sans_marionnette');
          flags.add(dream ? 'annonce:songe' : 'sans_songe');
          if (!same) this.#dawn = new Set(flags);
        }
        break;
      }
      case 'TIE':
        flags.add('annonce:egalite');
        break;
      case 'VOTE':
        if (table.ballot === 'decision') context = 'VOTE:decision';
        else if (last?.phase === 'TIE') {
          context = 'VOTE:second_tour';
          flags.add('annonce:second_tour');
        } else context = table.ballot === 'election' ? 'VOTE:election' : table.night ? 'VOTE:verdict' : 'VOTE:premier_jour';
        break;
      case 'DEBATE':
        context = table.night ? 'DEBATE:ouverture' : 'DEBATE:premier_jour';
        // L'élection du maire a pu séparer l'aube du débat.
        for (const flag of this.#dawn) flags.add(flag);
        if (last?.phase === 'VOTE') flags.add(table.mayor ? 'annonce:maire_elu' : 'annonce:mairie_vacante');
        break;
      case 'ENDED': {
        const alive = table.players.filter((p) => p.alive).length;
        flags.add(`vainqueur:${table.winner}`);
        // À la première manche, deux survivants peuvent être le couple, ou les autres si l'Ange est mort amoureux.
        add(alive === 2 && table.night >= 2, 'couple_vivant');
        add(alive !== 2 && table.night < 2, 'couple_ange');
        add(table.night < 3, 'partie_courte');
        break;
      }
      default:
    }
    if (table.phase === 'NIGHT') this.#dawn = new Set();
    add(!table.night && (table.phase === 'DEBATE' || table.phase === 'VOTE'), 'premier_jour');
    add(table.phase !== 'LOBBY', 'pas_en_salon');
    add(table.phase !== 'DEBATE', 'pas_en_debat');
    return { table, context, step, previous, flags };
  }
}

export const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Vrai si la condition est remplie. Celles des gestes et des secrets restent fausses tant que rien ne les pose. */
export function holds(condition: string, { flags, numbers, names, heard }: Facts): boolean {
  if (flags.has(condition)) return true;
  const colon = condition.indexOf(':');
  if (colon < 0) return false;
  const [name, wanted] = [condition.slice(0, colon), condition.slice(colon + 1)];
  if (name === 'apres') return heard(wanted);
  if (name === 'aucun_joueur') return !names.has(plain(wanted));
  const value = numbers[name];
  const range = /^(\d+)(?:-(\d+|et-plus))?$/.exec(wanted);
  if (value === undefined || !range) return false;
  const from = Number(range[1]);
  return value >= from && (range[2] === 'et-plus' || value <= Number(range[2] ?? from));
}
