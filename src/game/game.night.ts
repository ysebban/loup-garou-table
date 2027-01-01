import { LINES, type LineId, isLine, speak } from '../narration/narration.lines.ts';
import type { Player } from '../player/player.model.ts';
import { check } from '../shared/errors.ts';
import type { Change, Game } from './game.core.ts';
import type { NightInput, NightPanel } from './game.messages.ts';
import { type CallStatus, NIGHT_ORDER, NIGHT_TITLES, REPORT_TITLES, type NightChoice, type NightState, type NightStep } from './game.model.ts';
import type { NightCall } from './rules/rule.ts';

const isRest = (step: NightStep): step is 'sleep' | 'bond' | 'dawn' => ['sleep', 'bond', 'dawn'].includes(step);

function nightOf(game: Game): NightState {
  const { current } = game.state;
  if (!current) throw new Error('Aucune nuit en cours.');
  return current;
}

function callOf(game: Game, step: NightStep): NightCall {
  const rule = game.rules.find(({ call }) => call?.kind === step);
  if (!rule?.call) throw new Error(`Aucune règle pour l’appel ${step}.`);
  return rule.call;
}

/** Un rôle resté parmi les cartes écartées est appelé comme les autres : le silence dirait qu'il manque. */
const isAside = (game: Game, { kind }: NightCall): boolean => (game.state.aside as readonly string[]).includes(kind);

/** Étapes qui suivent. Relues après chaque appel : un échange de carte ou de camp vaut pour la même nuit. */
function stepsAfter(game: Game, step: NightStep): NightStep[] {
  const { night } = game.state;
  const due = NIGHT_ORDER.slice((NIGHT_ORDER as readonly string[]).indexOf(step) + 1).filter((next) => {
    if (next === 'bond') return game.rules.some((rule) => rule.bonds?.(night));
    const call = game.rules.find((rule) => rule.call?.kind === next)?.call;
    return call && (call.due?.(night) ?? true) && (awake(game, call) || isAside(game, call));
  });
  return [...due, 'dawn'];
}

const awake = (game: Game, call: NightCall): boolean => game.players.alive().some((p) => call.acts(p));

export function startNight(game: Game): void {
  const { state } = game;
  state.night++;
  game.ballots.clear();
  game.effects = { bite: null, healed: false, killed: [], deeds: [] };
  for (const rule of game.rules) rule.dusk?.();
  state.current = { step: 'sleep', stage: 'rest', vision: null, queue: stepsAfter(game, 'sleep'), answered: false, done: [] };
  announce(game, state.current, null);
}

function nextCall(game: Game): void {
  const night = nightOf(game);
  const previous = night.step;
  if (!isRest(previous)) {
    callOf(game, previous).close?.();
    night.done.push({ kind: previous, answered: night.answered });
  }
  night.answered = false;
  night.queue = stepsAfter(game, previous);
  night.step = night.queue.shift()!;
  announce(game, night, previous);
}

function announce(game: Game, night: NightState, previous: NightStep | null): void {
  const { step } = night;
  const clips = [`${previous}End`, game.config.phones && !isRest(step) ? `${step}Phone` : step].filter(isLine);
  if (isRest(step)) {
    night.stage = 'rest';
    // Le temps de reprendre son téléphone, de le déverrouiller et de lire sa carte.
    // Seul un MJ humain a besoin de lire ici la fin de l'appel précédent.
    if (step === 'bond') return game.enter('BOND', 'Chacun regarde sa carte', game.config.human ? speak(clips) : LINES.bond, 35, clips);
    return game.enter('NIGHT', NIGHT_TITLES[step], speak(clips), step === 'sleep' ? 8 : 5, clips);
  }
  const { human } = callOf(game, step);
  night.stage = 'calling';
  const text = game.config.human ? [speak(clips.slice(0, -1)), human].filter(Boolean).join(' ') : speak(clips);
  // Un navigateur qui ne signale jamais la fin de l'annonce ne doit pas bloquer la nuit.
  game.enter('NIGHT', NIGHT_TITLES[step], text, 15, clips);
}

/** Fin de la reconnaissance : les téléphones redeviennent noirs avant l'appel suivant. */
export function resumeNight(game: Game): void {
  const clips: LineId[] = ['asleep'];
  game.enter('NIGHT', NIGHT_TITLES.bond, speak(clips), 8, clips);
}

function waitForRole(game: Game): Change {
  const night = nightOf(game);
  // Au téléphone, l'écran de la personne appelée s'ouvre tout seul. Le délai compte le temps de le déverrouiller.
  // Le même pour un rôle que personne ne joue : plus court, il dirait à toute la table que la carte est écartée.
  const opens = game.config.phones;
  night.stage = opens ? 'acting' : 'waiting';
  game.startTimer(opens ? 45 : 30);
  return screens(game);
}

/** Où en est chaque appel de la nuit, dans l'ordre. C'est ce que la tablette dit à voix haute, et rien de plus. */
export function nightCalls(game: Game): { kind: NightChoice; status: CallStatus }[] {
  const { step, stage, answered, done } = nightOf(game);
  // Relue à chaque envoi : le Voleur vient peut-être de faire entrer la meute, et elle ne doit pas s'absenter un instant.
  const queue = stepsAfter(game, step);
  // Une vision en cours reste un appel en cours : son arrivée dirait qu'un choix a été fait, pas un tour passé.
  const closed = stage === 'covered';
  // Sans loup en jeu, la meute attend le Voleur : ne pas l'annoncer dirait où sont les loups.
  const owed = game.rules.some((rule) => rule.owesWolf?.(game.players.alive()));
  return NIGHT_ORDER.flatMap((kind): { kind: NightChoice; status: CallStatus }[] => {
    if (isRest(kind)) return [];
    const past = done.find((call) => call.kind === kind);
    if (past) return [{ kind, status: past.answered ? 'answered' : 'silent' }];
    if (kind === step) return [{ kind, status: !closed ? 'called' : answered ? 'answered' : 'silent' }];
    return queue.includes(kind) || (kind === 'loups' && owed) ? [{ kind, status: 'waiting' }] : [];
  });
}

/** Écrans qui suivent l'appel en cours. */
const screens = ({ config }: Game): Change => (config.phones ? 'all' : 'tablet');

/** Les réponses au téléphone sont closes : second tour de la meute, ou fin de l'appel. */
function closeCall(game: Game, call: NightCall): Change {
  if (!call.tally?.()) return cover(game);
  game.enter('NIGHT', NIGHT_TITLES[call.kind], LINES.tie, 30, ['tie']);
  return 'all';
}

function cover(game: Game): Change {
  const night = nightOf(game);
  night.vision = null;
  night.stage = 'covered';
  game.startTimer(5);
  // Les téléphones apprennent que l'appel est terminé.
  return 'all';
}

export function tickNight(game: Game): Change {
  const { step, stage } = nightOf(game);
  if (step === 'dawn') {
    dawn(game);
    return 'all';
  }
  if (stage === 'calling') return waitForRole(game);
  if (stage === 'acting' && game.config.phones) return closeCall(game, callOf(game, step));
  if (stage === 'acting' || stage === 'vision') return cover(game);
  nextCall(game);
  return 'all';
}

/** Victime que l'attaque de la meute atteint, avant la potion de vie. */
export function attacked(game: Game): Player | undefined {
  const victim = game.playerOf(game.effects.bite);
  if (!victim) return undefined;
  const saved = game.rules.some((rule) => rule.protects?.(victim)) && !game.rules.some((rule) => rule.exposes?.(victim));
  return saved ? undefined : victim;
}

/** Ordre fixe : protection, potion de vie, poison, marionnette, puis les morts entraînées par les précédentes. */
function dawn(game: Game): void {
  const { healed, killed } = game.effects;
  const bitten = healed ? undefined : attacked(game);
  // Une personne aussi empoisonnée meurt de toute façon : rien ne peut encaisser le coup à sa place.
  const absorbed = bitten && !killed.includes(bitten.id) && game.rules.some((rule) => rule.absorbs?.(bitten));
  // Avant d'appliquer les morts : la meute entière est encore là pour répondre de son attaque.
  if (bitten && !absorbed) for (const rule of game.rules) rule.devoured?.(bitten);
  for (const rule of game.rules) rule.recount?.();
  game.state.afterDeaths = 'DEBATE';
  game.casualties([...(bitten && !absorbed ? [bitten.id] : []), ...killed], REPORT_TITLES.dawn);
}

/** Contenu de la tablette pour l'appel en cours. Si la nuit se joue au téléphone, elle ne fait qu'annoncer. */
export const nightPanel = (game: Game): NightPanel =>
  (game.config.phones && nightOf(game).stage !== 'calling' ? { stage: 'rest' } : panelOf(game));

const isCalled = (game: Game, player: Player): boolean => {
  const { step } = nightOf(game);
  return player.alive && !isRest(step) && callOf(game, step).acts(player);
};

/** Personnes que l'appel en cours concerne. */
export const calledNow = (game: Game): Player[] => game.players.alive().filter((p) => isCalled(game, p));

/** Contenu du téléphone de la personne appelée, ou null si le sien montre seulement le suivi. */
export function phonePanel(game: Game, player: Player): NightPanel | null {
  // Appel terminé, avec ou sans réponse : cette personne suit la nuit comme les autres.
  if (!game.config.phones || !isCalled(game, player) || ['calling', 'covered'].includes(nightOf(game).stage)) return null;
  return panelOf(game, player);
}

/** Seule vue qui dépend des rôles vivants. */
function panelOf(game: Game, player?: Player): NightPanel {
  const { step, stage, vision } = nightOf(game);
  if (stage === 'vision') return { stage, ...vision! };
  if (isRest(step)) return { stage: 'rest' };
  return stage === 'acting' ? { stage, ...callOf(game, step).panel(player) } : { stage };
}

/**
 * Saisie sur la tablette. Aucun nom d'acteur n'est demandé : la présence de la bonne personne
 * devant l'écran relève de la confiance à table. Au téléphone, `player` doit être la personne appelée.
 */
export function nightInput(game: Game, input: NightInput, player?: Player): Change {
  const { state } = game;
  check(state.phase === 'NIGHT' && input.turn === state.turn && !game.expired, 'STALE', 'Appel terminé.');
  const night = nightOf(game);
  check(game.config.phones && input.kind !== 'spoken' ? player && isCalled(game, player) : !player,
    'FORBIDDEN', 'Ce n’est pas à cet écran de jouer.');
  if (input.kind === 'spoken') return !game.config.human && night.stage === 'calling' ? waitForRole(game) : null;
  if (input.kind === 'wake' && night.stage === 'waiting') {
    // Rôle absent de la partie : l'écran reste identique jusqu'à la fin du délai. Seul un MJ hors jeu peut le savoir.
    if (!awake(game, callOf(game, night.step))) {
      check(!game.config.human, 'FORBIDDEN', 'Personne ne joue ce rôle. Passez à la suite.');
      return null;
    }
    night.stage = 'acting';
    game.startTimer(30);
    return 'tablet';
  }
  if (input.kind === 'hide' && night.stage === 'vision') return cover(game);

  const panel = player ? phonePanel(game, player) : nightPanel(game);
  check(panel?.stage === 'acting' && input.kind === panel.kind, 'FORBIDDEN', 'Action indisponible.');
  const chosen = 'targets' in input ? input.targets : 'target' in input ? [input.target, 'second' in input ? input.second : null] : [];
  for (const id of chosen) {
    check(id === null || panel.targets.includes(id), 'BAD_TARGET', 'Cible interdite.');
  }
  const call = callOf(game, input.kind);
  const seen = call.choose(input, player);
  night.answered = true;
  if (player && call.tally) {
    const waiting = game.players.alive().some((p) => call.acts(p) && !game.ballots.has(p.id));
    return waiting ? 'all' : closeCall(game, call);
  }
  if (!seen) return cover(game);
  if ('wolf' in seen) night.vision = seen;
  else {
    for (const rule of game.rules) rule.saw?.(seen);
    night.vision = { name: seen.name, role: seen.role! };
  }
  night.stage = 'vision';
  game.startTimer(6);
  return screens(game);
}
