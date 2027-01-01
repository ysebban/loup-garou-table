import type { Personal } from '../../src/game/game.messages.ts';
import { recapOf } from '../game/story.ts';

export type DayPersonal = Extract<Personal, { role: unknown }>;

/** Ce que le téléphone dit de l'étape : où en est le village, et ce qu'il attend de cette personne. */
export interface Prompt {
  title: string;
  text: string;
  /** Avancement commun, sans dire qui a répondu. */
  count: string;
  button: string | null;
  /** Derniers événements, du plus récent au plus ancien. */
  events: readonly string[];
  /** Résumé de la nuit ou du vote que l'écran annonce. */
  recap: readonly string[];
}

/** Étapes où l'annonce du matin ou du vote a quitté l'écran : le téléphone la rappelle. */
const REMINDED = ['DEBATE', 'VOTE', 'TIE', 'HUNTER'];

export function promptOf({ table, action }: DayPersonal, me: string): Prompt {
  const { phase, players } = table;
  const { alive = false, muted = false, voteless = false } = players.find((p) => p.id === me) ?? {};
  let { title, text } = table;
  let count = '';
  let button: string | null = null;
  const voters = players.filter((p) => p.alive && !p.voteless).length;

  if (phase === 'LOBBY') text = players.length < table.expected ? 'En attente des autres téléphones.' : 'La tablette va distribuer les cartes.';
  if (phase === 'CARDS') {
    title = action ? 'Ta carte secrète' : 'Carte confirmée';
    text = action ? 'Touche le sceau pour la lire, à l’abri des regards, puis « Cacher ».' : 'Attends que chacun ait vu sa carte.';
    count = `${table.ready} ${table.ready > 1 ? 'cartes confirmées' : 'carte confirmée'} sur ${table.expected}`;
  }
  if (phase === 'DEBATE') {
    if (action?.kind === 'debate' && action.ready) text = 'C’est noté. La tablette ouvrira le vote.';
    // Avec l'Ange, le débat d'ouverture a sa propre annonce, et rien d'autre ne la rappelle.
    else if (action?.kind === 'debate' && table.night) text = 'Débats avec les autres. Dis-le quand ton choix est fait.';
    count = `${table.ready} ${table.ready > 1 ? 'prêts' : 'prêt'} à voter sur ${voters}`;
  }
  if (phase === 'VOTE' && table.ballot !== 'decision') count = `${table.received} ${table.received > 1 ? 'bulletins reçus' : 'bulletin reçu'} sur ${voters}`;
  if (!alive && phase !== 'ENDED') {
    title = 'Tu es hors jeu';
    text = 'Garde le silence et suis la partie.';
  }
  if (muted && phase === 'DEBATE') text = 'Ta marionnette est brisée : tu ne parles plus. Fais des gestes, puis vote.';
  if (voteless && phase === 'VOTE') text = 'Le village t’a retiré ton droit de vote. Tu peux encore débattre.';
  if (phase === 'BOND') text = 'Touche le sceau, à l’abri des regards. Ta carte te dira si Cupidon a pensé à toi.';
  const recap = recapOf(table);
  if (table.paused) return { title: 'En pause', text: 'Attendez la reconnexion de la tablette.', count: '', button: null, events: [], recap: [] };

  if (action?.kind === 'debate') button = action.ready ? 'Attends, pas encore' : 'Prêt à voter';
  if (action?.kind === 'vote') {
    const answered = action.choice !== null || action.passed;
    button = answered ? 'Changer mon vote' : 'Voter';
    if (answered) text = 'C’est noté. Tu peux encore changer jusqu’à la clôture.';
  }
  if (action?.kind === 'hunter') {
    title = 'À toi de jouer';
    text = 'Garde ton écran à l’abri des regards.';
    button = 'Ouvrir en privé';
  }
  return { title, text, count, button, events: REMINDED.includes(phase) && !recap ? table.history.slice(-2).map((past) => past.text).reverse() : [],
    recap: recap?.details ?? [] };
}
