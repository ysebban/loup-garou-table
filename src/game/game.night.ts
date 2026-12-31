import { LINES, type LineId, isLine, speak } from '../narration/narration.lines.ts';
import type { Player } from '../player/player.model.ts';
import { check } from '../shared/errors.ts';
import type { Change, Game } from './game.core.ts';
import type { NightInput, NightPanel } from './game.messages.ts';
import { NIGHT_ORDER, NIGHT_TITLES, REPORT_TITLES, type NightState, type NightStep } from './game.model.ts';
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
  game.effects = { bite: null, healed: false, killed: [] };
  for (const rule of game.rules) rule.dusk?.();
  state.current = { step: 'sleep', stage: 'rest', vision: null, queue: stepsAfter(game, 'sleep') };
  announce(game, state.current, null);
}

function nextCall(game: Game): void {
  const night = nightOf(game);
  const previous = night.step;
  if (!isRest(previous)) callOf(game, previous).close?.();
  night.queue = stepsAfter(game, previous);
  night.step = night.queue.shift()!;
  announce(game, night, previous);
}

function announce(game: Game, night: NightState, previous: NightStep | null): void {
  const { step } = night;
  const clips = [`${previous}End`, step].filter(isLine);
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
  nightOf(game).stage = 'waiting';
  game.startTimer(30);
  return 'tablet';
}

function cover(game: Game): Change {
  const night = nightOf(game);
  night.vision = null;
  night.stage = 'covered';
  game.startTimer(5);
  return 'tablet';
}

export function tickNight(game: Game): Change {
  const { step, stage } = nightOf(game);
  if (step === 'dawn') {
    dawn(game);
    return 'all';
  }
  if (stage === 'calling') return waitForRole(game);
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
  game.state.afterDeaths = 'DEBATE';
  game.casualties([...(bitten && !absorbed ? [bitten.id] : []), ...killed], REPORT_TITLES.dawn);
}

/** Contenu de la tablette pour l'appel en cours. Seule vue qui dépend des rôles vivants. */
export function nightPanel(game: Game): NightPanel {
  const { step, stage, vision } = nightOf(game);
  if (stage === 'vision') return { stage, ...vision! };
  if (isRest(step)) return { stage: 'rest' };
  return stage === 'acting' ? { stage, ...callOf(game, step).panel() } : { stage };
}

/**
 * Saisie sur la tablette. Aucun nom d'acteur n'est demandé : la présence de la bonne personne
 * devant l'écran relève de la confiance à table.
 */
export function nightInput(game: Game, input: NightInput): Change {
  const { state } = game;
  check(state.phase === 'NIGHT' && input.turn === state.turn && !game.expired, 'STALE', 'Appel terminé.');
  const night = nightOf(game);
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

  const panel = nightPanel(game);
  check(panel.stage === 'acting' && input.kind === panel.kind, 'FORBIDDEN', 'Action indisponible.');
  const chosen = 'targets' in input ? input.targets : 'target' in input ? [input.target, 'second' in input ? input.second : null] : [];
  for (const id of chosen) {
    check(id === null || panel.targets.includes(id), 'BAD_TARGET', 'Cible interdite.');
  }
  const seen = callOf(game, input.kind).choose(input);
  if (!seen) return cover(game);
  if ('wolf' in seen) night.vision = seen;
  else {
    for (const rule of game.rules) rule.saw?.(seen);
    night.vision = { name: seen.name, role: seen.role! };
  }
  night.stage = 'vision';
  game.startTimer(6);
  return 'tablet';
}
