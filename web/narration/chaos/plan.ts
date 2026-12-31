import type { Settings } from './bank.ts';
import type { Moment } from './moment.ts';
import { shuffle } from './rota.ts';

/** Occasion de parler. Ses tirages sont faits au début de l'étape, avant que quiconque ait pu agir. */
export interface Cue {
  readonly from: readonly string[];
  readonly contexts: readonly string[];
  /** Secondes après la fin de l'annonce. */
  readonly at: number;
  /** Une réouverture de la même étape, après une réécoute, ne la rejoue pas. */
  readonly opening?: boolean;
  /** Seulement si personne n'a touché la tablette depuis un moment. */
  readonly idle?: boolean;
}

const NIGHT = ['nuit-contact', 'nuit-maladresse', 'nuit-village', 'nuit-silence', 'nuit-protestation', 'nuit-anecdote', 'nuit-fausse-alerte', 'nuit-chaos-total'];
const DAWN = ['aube-un-mort', 'aube-plusieurs-morts', 'aube-sans-mort', 'reveil'];
const SERIALS = ['origine', 'brouette', 'chevre', 'boulanger', 'facteur', 'ancien-maire', 'bourbe'];
const DUETS = ['duo-chaise', 'duo-remplacement', 'duo-critique', 'duo-secret', 'duo-salaire', 'duo-chevre', 'duo-noix', 'duo-fin'];
const ENDINGS = ['fin-village', 'fin-loups', 'fin-amoureux', 'fin-amoureux-ange', 'fin-ange', 'fin-loup-blanc', 'fin-personne'];
const REPORTS: Record<string, string> = {
  'REPORT:verdict': 'vote-fin', 'REPORT:grace': 'idiot-gracie', 'REPORT:tir': 'chasseur-tir', 'REPORT:crepuscule': 'rouille',
  'REPORT:egalite': 'egalite', 'REPORT:aucune_voix': 'aucune-voix', 'REPORT:maire_abstention': 'maire-abstention',
};
const VOTES: Record<string, string> = {
  'VOTE:verdict': 'vote-ouverture', 'VOTE:premier_jour': 'premier-vote', 'VOTE:second_tour': 'second-tour',
  'VOTE:election': 'mairie-election', 'VOTE:decision': 'maire-tranche',
};

/** Occasions d'une étape, hors appels de nuit. `commented` : l'aube a déjà eu sa réplique. */
export function plan({ table, context, step, flags }: Moment, { event }: Settings, commented: boolean, random: () => number): Cue[] {
  const maybe = (cue: Cue): Cue[] => (random() < event ? [cue] : []);
  const opening = (from: readonly string[], contexts = [context]): Cue => ({ from, contexts, at: 0.4, opening: true });
  const between = (from: number, to: number) => from + random() * (to - from);
  const later = (at: number, from: string, contexts: readonly string[]): Cue => ({ from: [from], contexts, at });

  switch (table.phase) {
    case 'LOBBY': {
      const talk = (at: number, from: readonly string[]): Cue => ({ from, contexts: ['LOBBY'], at });
      return [
        talk(between(10, 15), ['retour-table', 'revanche', 'parties', 'effectif', 'salon-attente']),
        talk(between(55, 70), ['legendaire', ...DUETS, 'heure', ...SERIALS, 'tirade']),
        { ...talk(100, ['inactivite-salon']), idle: true },
        talk(between(130, 150), ['salon-attente']),
        { ...talk(200, ['inactivite-salon']), idle: true },
        talk(between(230, 260), ['tirade', 'salon-attente']),
        { ...talk(330, ['inactivite-salon']), idle: true },
      ];
    }
    case 'CARDS': return [
      ...maybe(opening(shuffle(['salon-complet', 'cartes'], random))),
      { from: ['cartes-lent'], contexts: ['CARDS'], at: 25 },
    ];
    case 'NIGHT':
      if (step === 'sleep') return [opening(['coucher'])];
      return step === 'dawn' ? maybe(opening(asides(flags))) : [];
    case 'REPORT':
      // Une aube chargée d'annonces laisse les répliques à l'ouverture du débat.
      if (context === 'REPORT:aube') return flags.has('annonce:marionnette') || flags.has('annonce:songe') ? [] : maybe(opening(shuffle(DAWN, random)));
      return maybe(opening([REPORTS[context]!]));
    case 'HUNTER': return [opening(['chasseur-attente']), { from: ['inactivite-jour'], contexts: ['HUNTER'], at: 40, idle: true }];
    case 'TIE': return maybe(opening(['egalite']));
    case 'VOTE': return [
      ...maybe(opening([VOTES[context]!])),
      ...maybe(later(between(35, 55), 'vote-traine', ['VOTE:milieu', 'VOTE:fin'])),
    ];
    case 'DEBATE': return [
      ...maybe(opening(table.night
        ? ['mairie-elue', 'mairie-vacante', 'marionnette', 'songe', ...(commented ? [] : shuffle(DAWN, random)), 'debat-ouverture']
        : ['premier-jour'])),
      // Sans chrono, un débat qui dure se remarque, puis le narrateur pousse vers le vote. Personne n'est obligé de l'écouter.
      ...maybe(later(between(60, 90), 'debat-long', ['DEBATE:milieu'])),
      ...maybe(later(between(170, 200), 'debat-fin', ['DEBATE:fin'])),
    ];
    case 'ENDED': return [
      opening(ENDINGS),
      { from: ['legendaire', ...DUETS, 'parties', ...SERIALS, 'heure', 'tirade'], contexts: ['ENDED'], at: 25 },
      { from: ['revanche'], contexts: ['ENDED'], at: 90 },
      { from: ['inactivite-jour'], contexts: ['ENDED'], at: 150, idle: true },
      { from: ['tirade'], contexts: ['ENDED'], at: 240 },
    ];
    default: return [];
  }
}

export const isDawn = (category: string): boolean => DAWN.includes(category);

/** Apartés sur l'appel précédent. Ils parlent du personnage, jamais de ce qui vient de se passer. */
const asides = (flags: ReadonlySet<string>): string[] =>
  [...flags].filter((flag) => flag.startsWith('appel_precedent:')).map((flag) => `aparte-${flag.slice(flag.indexOf(':') + 1)}`);

/** Sans réponse, un appel dure 30 secondes. Avec une réponse, il peut aller jusqu'à 70. */
const UNANSWERED = 30;
const LONGEST = 60;

/** Un créneau de nuit : ce qu'il peut dire, quand, et la place qu'il a. */
export interface Slot { readonly at: number; readonly from: readonly string[]; readonly contexts: readonly string[]; readonly room: number }

/**
 * Calendrier complet d'un appel, fixé quand son annonce finit. `reserve` garde une réplique et rend sa durée.
 * Il ne reçoit rien de ce qui se passe ensuite : aucun contact ne peut le modifier.
 */
export function night({ step, previous, flags }: Moment, { night: [least, most], event }: Settings, margin: number,
  random: () => number, reserve: (slot: Slot) => number | null): void {
  if (step === null || step === 'sleep' || step === 'bond' || step === 'dawn') return;
  const gap = () => least + random() * (most - least);
  const special = previous === 'sleep' ? ['premiere-heure'] : asides(flags);
  let from = random() < event ? [...special, ...NIGHT] : NIGHT;
  let contexts = ['NIGHT:premier_creneau', 'NIGHT:creneau'];
  let at = gap() / 2;
  while (at < LONGEST) {
    // Aucune réplique ne chevauche la fin d'un appel resté sans réponse.
    const end = at < UNANSWERED ? UNANSWERED : LONGEST;
    const seconds = reserve({ at, from, contexts, room: end - at - margin });
    if (seconds === null && end === LONGEST) return;
    at = seconds === null ? UNANSWERED + 0.5 : at + seconds + gap();
    from = NIGHT;
    contexts = ['NIGHT:creneau'];
  }
}
