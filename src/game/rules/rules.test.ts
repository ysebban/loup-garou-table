import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Player } from '../../player/player.model.ts';
import { PlayerRepository } from '../../player/player.repository.ts';
import type { GameSetup } from '../../room/room.messages.ts';
import { GameError } from '../../shared/errors.ts';
import { Game } from '../game.core.ts';
import type { Act, NightInput } from '../game.messages.ts';
import { NIGHT_CHOICES, type Role, SPECIAL_ROLES } from '../game.model.ts';
import { nightCalls, nightPanel } from '../game.night.ts';
import { configure, deal as dealCards, deckOf } from '../game.setup.ts';
import { personal, publicTable, tabletTable } from '../game.views.ts';
import { seeded } from '../../../tests/support/table.ts';
import { RULES } from './registry.ts';
import { type RuleModule, always } from './rule.ts';

/** Textes de l'histoire, sans les détails. */
const told = (game: Game) => game.state.history.map(({ text }) => text);

const setup: GameSetup = {
  expected: 5, wolves: 1, roles: [], tie: 'none', human: false, electMayor: false, sleepwalking: false, phones: false,
};

/** Partie distribuée dans l'ordre des places : loups, rôles spéciaux, villageois. */
function deal(options: Partial<GameSetup> = {}, rules = RULES, random = () => 0.999) {
  let time = 0;
  const players = new PlayerRepository();
  const config = configure({ ...setup, ...options });
  for (let i = 0; i < config.expected; i++) {
    players.add({ id: `p${i}`, token: `t${i}`, name: `Nom${i}`, spoken: `Nom${i}`, alive: true, ready: false, online: true, connection: i, role: null });
  }
  const game = new Game({ config, players, now: () => time, random: () => random(), pace: 1, rules });
  game.setTabletPresent(true);
  game.advance(game.state.turn, null);
  const seats = players.all();
  let ticks = 0;
  const tick = () => {
    // Une étape jamais atteinte ferait tourner l'essai sans fin.
    assert.ok(++ticks < 5000, `bloqué : ${game.state.phase}, ${game.state.title}`);
    time += 200_000;
    return game.next ? game.advance(game.state.turn, null) : game.tick();
  };
  for (const seat of seats) game.act(seat, { t: 'act', turn: game.state.turn, kind: 'ready' });
  const until = (phase: string) => { while (game.state.phase !== phase) tick(); };
  const wake = (step: string) => {
    while (game.state.current?.step !== step || game.state.current.stage !== 'waiting') tick();
    game.nightInput({ t: 'night_input', turn: game.state.turn, kind: 'wake' });
  };
  return { game, seats, tick, until, wake, now: () => time };
}

describe('Registre des règles', () => {
  it('identifiants, appels et rangs de victoire uniques ; chaque appel prévu a sa règle', () => {
    const { game } = deal({ expected: SPECIAL_ROLES.length + 2, roles: [...SPECIAL_ROLES] });
    const unique = (values: readonly unknown[]) => assert.equal(new Set(values).size, values.length, String(values));
    unique(RULES.map(({ id }) => id));
    unique(game.rules.flatMap(({ victory }) => victory?.rank ?? []));
    assert.deepEqual(game.rules.flatMap(({ call }) => call?.kind ?? []).sort(), [...NIGHT_CHOICES].sort());
  });

  it('une règle dont le rôle est absent n’existe pas dans la partie', () => {
    assert.equal(deal().game.rules.length, RULES.filter(({ active }) => active(configure(setup))).length);
    assert.ok(deal().game.rules.length < RULES.length);
  });

  it('l’ordre du registre ne change pas la nuit', () => {
    const calls = (rules: readonly RuleModule[]) => {
      const t = deal({ expected: SPECIAL_ROLES.length + 2, roles: [...SPECIAL_ROLES] }, rules);
      t.until('NIGHT');
      return t.game.state.current!.queue;
    };
    assert.deepEqual(calls([...RULES].reverse()), calls(RULES));
  });

  it('deux tables gardent chacune leurs souvenirs', () => {
    const options = { expected: 6, roles: ['salvateur' as const] };
    const [one, two] = [deal(options), deal(options)];
    for (const { wake } of [one, two]) wake('salvateur');
    one.game.nightInput({ t: 'night_input', turn: one.game.state.turn, kind: 'salvateur', target: 'p3' });
    two.game.nightInput({ t: 'night_input', turn: two.game.state.turn, kind: 'salvateur', target: 'p4' });
    for (const [{ game, wake, until }, guarded] of [[one, 'p3'], [two, 'p4']] as const) {
      until('DEBATE');
      wake('salvateur');
      const panel = nightPanel(game);
      assert.ok(panel.stage === 'acting');
      assert.deepEqual(game.players.alive().map(({ id }) => id).filter((id) => !panel.targets.includes(id)), [guarded]);
    }
  });
});

/** Joue une nuit. Chaque appel reçoit le choix donné, ou expire. */
function night({ game, wake, until }: ReturnType<typeof deal>, choices: Record<string, object>): void {
  for (const step of [...game.state.current!.queue]) {
    if (!(step in choices)) continue;
    wake(step);
    game.nightInput({ t: 'night_input', turn: game.state.turn, kind: step, ...choices[step] } as NightInput);
  }
  until('REPORT');
}
/** Laisse passer le jour sans éliminer personne, jusqu'à la nuit suivante. */
const sleep = ({ game, until }: ReturnType<typeof deal>) => { until('DEBATE'); until('NIGHT'); assert.equal(game.state.phase, 'NIGHT'); };

describe('Marionnettiste', () => {
  // Places : p0 le loup, puis les rôles spéciaux dans l'ordre de SPECIAL_ROLES, puis les villageois.
  const bite = (target: string) => ({ loups: { target } });
  const muted = ({ game }: ReturnType<typeof deal>) => publicTable(game, 'ABCD', 'DEBATE').players.filter((p) => p.muted).map(({ id }) => id);

  it('la première attaque casse la marionnette, la deuxième tue ; entre les deux, vote et mairie', () => {
    const t = deal({ expected: 6, roles: ['marionnettiste'], electMayor: true });
    const { game, seats, until } = t;
    const puppeteer = seats[1]!;
    night(t, bite('p1'));
    assert.deepEqual([puppeteer.alive, game.isMuted(puppeteer), muted(t)], [true, true, ['p1']]);
    assert.match(game.state.text, /Aucune élimination\. La marionnette de Nom1 s’est brisée/);
    assert.deepEqual(game.state.clips, ['day', 'safe', 'puppet']);
    assert.match(told(game).join('\n'), /Aube 1 · La marionnette de Nom1/);

    until('VOTE');
    for (const seat of seats) game.act(seat, { t: 'act', turn: game.state.turn, kind: 'vote', target: seat === puppeteer ? 'p0' : 'p1' });
    assert.equal(game.state.mayor, 'p1');
    until('VOTE');
    assert.equal(game.actionFor(puppeteer)?.kind, 'vote');
    until('NIGHT');
    night(t, bite('p1'));
    assert.deepEqual([puppeteer.alive, game.state.mayor, muted(t)], [false, null, []]);
    assert.doesNotMatch(game.state.text, /marionnette/);
  });

  it('une protection ou une potion de vie gardent la marionnette intacte', () => {
    for (const [role, saved] of [['salvateur', { salvateur: { target: 'p2' } }], ['sorciere', { sorciere: { save: true, target: null } }]] as const) {
      const t = deal({ expected: 7, roles: [role, 'marionnettiste'] });
      const puppeteer = t.seats[2]!;
      assert.equal(puppeteer.role, 'marionnettiste');
      night(t, { ...bite('p2'), ...saved });
      assert.deepEqual([puppeteer.alive, muted(t), t.game.state.clips], [true, [], ['day', 'safe']], role);
      sleep(t);
      night(t, bite('p2'));
      assert.deepEqual([puppeteer.alive, muted(t)], [true, ['p2']], role);
    }
  });

  it('poison, vote et tir tuent malgré la marionnette ; mordu et empoisonné la même nuit, rien ne l’annonce', () => {
    const poisoned = deal({ expected: 7, roles: ['sorciere', 'marionnettiste'] });
    night(poisoned, { ...bite('p2'), sorciere: { save: false, target: 'p2' } });
    assert.equal(poisoned.seats[2]!.alive, false);
    assert.match(poisoned.game.state.text, /Hors jeu — Nom2\.$/);

    const voted = deal({ expected: 6, roles: ['marionnettiste'] });
    voted.until('VOTE');
    for (const seat of voted.seats) voted.game.act(seat, { t: 'act', turn: voted.game.state.turn, kind: 'vote', target: seat.id === 'p1' ? 'p0' : 'p1' });
    assert.equal(voted.seats[1]!.alive, false);
  });

  it('chagrin la même nuit : la marionnette cède, mais personne n’est annoncé muet', () => {
    const t = deal({ expected: 8, roles: ['cupidon', 'sorciere', 'marionnettiste'] });
    night(t, { cupidon: { target: 'p3', second: 'p5' }, ...bite('p3'), sorciere: { save: false, target: 'p5' } });
    assert.deepEqual([t.seats[3]!.alive, t.seats[5]!.alive, muted(t)], [false, false, []]);
    assert.doesNotMatch(t.game.state.text, /marionnette/);
  });

  it('la Sorcière voit la victime sans apprendre son rôle, et personne ne sait rien avant l’aube', () => {
    const t = deal({ expected: 7, roles: ['sorciere', 'marionnettiste'] });
    t.wake('loups');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'loups', target: 'p2' });
    t.wake('sorciere');
    const panel = nightPanel(t.game);
    assert.equal('victim' in panel && panel.victim, 'Nom2');
    assert.doesNotMatch(JSON.stringify(panel), /marionnett/);
    assert.deepEqual(muted(t), []);
  });
});

describe('Somnambulisme', () => {
  const options = { expected: 6, roles: ['voyante' as const], sleepwalking: true };

  it('au matin, le rôle vu est annoncé sans le nom, même si la Voyante meurt cette nuit-là', () => {
    const t = deal(options);
    night(t, { voyante: { target: 'p0' }, loups: { target: 'p1' } });
    assert.equal(t.seats[1]!.alive, false);
    assert.deepEqual(t.game.state.clips, ['day', 'outOne', 'dream-loup-garou']);
    assert.match(t.game.state.text, /Elle a vu un Loup-Garou\.$/);
    assert.doesNotMatch(t.game.state.text + told(t.game).join(), /Nom0/);
    sleep(t);
    night(t, {});
    assert.deepEqual(t.game.state.clips, ['day', 'safe'], 'le songe ne se répète pas');
  });

  it('sans vision ou sans l’option, aucune annonce ; sans Voyante, la composition est refusée', () => {
    const silent = deal(options);
    night(silent, {});
    assert.deepEqual(silent.game.state.clips, ['day', 'safe']);
    const plain = deal({ ...options, sleepwalking: false, phones: false });
    night(plain, { voyante: { target: 'p0' } });
    assert.deepEqual(plain.game.state.clips, ['day', 'safe']);
    assert.throws(() => deal({ sleepwalking: true }), (error) => error instanceof GameError && error.code === 'BAD_CONFIG');
  });

  it('chaque rôle visible a sa prise, et les annonces du matin gardent leur ordre', () => {
    const roles = SPECIAL_ROLES.filter((role) => role !== 'cupidon');
    for (const target of deal({ expected: SPECIAL_ROLES.length + 2, roles, sleepwalking: true }).seats.filter(({ role }) => role !== 'voyante')) {
      const t = deal({ expected: SPECIAL_ROLES.length + 2, roles, sleepwalking: true });
      const puppeteer = t.seats.find(({ role }) => role === 'marionnettiste')!.id;
      t.until('NIGHT');
      night(t, { voyante: { target: target.id }, loups: { target: puppeteer } });
      assert.deepEqual(t.game.state.clips, ['day', 'safe', 'puppet', `dream-${target.role}`]);
    }
  });
});

describe('Renard', () => {
  const options = { expected: 7, wolves: 2, roles: ['renard' as const] }; // p0 et p1 loups, p2 Renard
  const sniff = (t: ReturnType<typeof deal>, targets: string[]) => {
    t.wake('renard');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'renard', targets });
    return nightPanel(t.game);
  };

  it('un loup au moins : il l’apprend sans nombre ni nom, et garde son flair', () => {
    for (const group of [['p0', 'p3', 'p6'], ['p0', 'p1', 'p2']]) {
      const t = deal(options);
      assert.deepEqual(sniff(t, group), { stage: 'vision', wolf: true });
      t.until('REPORT');
      sleep(t);
      assert.ok(t.game.state.current!.queue.includes('renard'));
    }
  });

  it('aucun loup : il perd son flair et n’est plus appelé', () => {
    const t = deal(options);
    assert.deepEqual(sniff(t, ['p2', 'p4', 'p6']), { stage: 'vision', wolf: false });
    t.until('REPORT');
    sleep(t);
    assert.ok(!t.game.state.current!.queue.includes('renard'));
  });

  it('passer ou laisser expirer garde le flair', () => {
    for (const targets of [[], null]) {
      const t = deal(options);
      if (targets) assert.deepEqual(sniff(t, targets), { stage: 'covered' });
      t.until('REPORT');
      sleep(t);
      assert.ok(t.game.state.current!.queue.includes('renard'));
    }
  });

  it('refuse une ou deux personnes, un doublon, un mort ou un inconnu, sans consommer le flair', () => {
    const t = deal(options);
    night(t, { loups: { target: 'p5' } });
    sleep(t);
    t.wake('renard');
    for (const targets of [['p0'], ['p0', 'p3'], ['p3', 'p3', 'p4'], ['p3', 'p4', 'p5'], ['p3', 'p4', 'p9']]) {
      assert.throws(() => t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'renard', targets }),
        (error) => error instanceof GameError && error.code === 'BAD_TARGET', String(targets));
    }
    assert.equal(nightPanel(t.game).stage, 'acting');
  });
});

describe('Chevalier à l’épée rouillée', () => {
  const options = { expected: 9, wolves: 2, roles: ['chevalier' as const] }; // p0 et p1 loups, p2 Chevalier
  const dusk = (t: ReturnType<typeof deal>) => { t.until('DEBATE'); while (t.game.state.phase !== 'NIGHT' && t.game.state.title !== 'Crépuscule' && t.game.state.phase !== 'ENDED') t.tick(); };

  it('dévoré, il condamne un seul loup tiré au sort, qui meurt à la tombée de la nuit', () => {
    for (const [value, sick, safe] of [[0, 0, 1], [0.999, 1, 0]] as const) {
      let drawn = 0;
      let random = 0.999;
      const t = deal(options, RULES, () => { drawn++; return random; });
      random = value;
      const before = drawn;
      night(t, { loups: { target: 'p2' } });
      assert.equal(drawn - before, 1, 'un seul tirage');
      assert.deepEqual([t.seats[2]!.alive, t.seats[0]!.alive, t.seats[1]!.alive], [false, true, true], 'la journée se joue normalement');
      dusk(t);
      assert.deepEqual([t.seats[sick]!.alive, t.seats[safe]!.alive], [false, true]);
      assert.deepEqual([t.game.state.phase, t.game.state.night, t.game.state.clips], ['REPORT', 1, ['rust', 'outOne']]);
      t.tick();
      assert.deepEqual([t.game.state.phase, t.game.state.night], ['NIGHT', 2]);
      t.until('REPORT');
      dusk(t);
      assert.equal(t.game.state.phase, 'NIGHT', 'la rouille ne frappe qu’une fois');
    }
  });

  it('ni le poison, ni le vote, ni une attaque annulée ne déclenchent la rouille', () => {
    const cases = [
      ['sorciere', { sorciere: { save: false, target: 'p3' } }],
      ['sorciere', { loups: { target: 'p3' }, sorciere: { save: true, target: null } }],
      ['salvateur', { salvateur: { target: 'p3' }, loups: { target: 'p3' } }],
    ] as const;
    for (const [role, choices] of cases) {
      const t = deal({ ...options, roles: [role, 'chevalier'] });
      assert.equal(t.seats[3]!.role, 'chevalier');
      night(t, choices);
      dusk(t);
      assert.deepEqual([t.game.state.phase, t.seats[0]!.alive && t.seats[1]!.alive], ['NIGHT', true], role);
    }
    const voted = deal(options);
    voted.until('VOTE');
    for (const seat of voted.seats) voted.game.act(seat, { t: 'act', turn: voted.game.state.turn, kind: 'vote', target: seat.id === 'p2' ? 'p0' : 'p2' });
    assert.equal(voted.seats[2]!.alive, false);
    voted.tick();
    assert.equal(voted.game.state.phase, 'NIGHT');
  });

  it('loup malade éliminé par le vote : aucun nouveau tirage le soir', () => {
    const t = deal(options);
    night(t, { loups: { target: 'p2' } });
    t.until('VOTE');
    for (const seat of t.game.players.alive()) t.game.act(seat, { t: 'act', turn: t.game.state.turn, kind: 'vote', target: seat.id === 'p1' ? 'p0' : 'p1' });
    t.tick();
    assert.deepEqual([t.game.state.phase, t.seats[0]!.alive], ['NIGHT', true]);
  });

  it('dernier loup malade : le village gagne le soir ; s’il ne reste que des loups le matin, la meute a déjà gagné', () => {
    const t = deal({ ...options, wolves: 1 });
    night(t, { loups: { target: 'p1' } });
    dusk(t);
    t.until('ENDED');
    assert.equal(t.game.state.winner, 'village');

    const late = deal({ ...options, wolves: 1 });
    for (const seat of late.seats.slice(2)) seat.alive = false;
    night(late, { loups: { target: 'p1' } });
    late.until('ENDED');
    assert.equal(late.game.state.winner, 'loups');
  });

  it('à trois, Chevalier, villageois et loup : la rouille passe dès l’aube, sans journée, même si le loup est maire', () => {
    const t = deal({ ...options, wolves: 1, electMayor: true });
    t.game.state.mayor = 'p0';
    for (const seat of t.seats.slice(3)) seat.alive = false;
    night(t, { loups: { target: 'p1' } });
    t.tick();
    assert.deepEqual([t.game.state.title, t.seats[0]!.alive, t.game.state.clips], ['Crépuscule', false, ['rust', 'outOne']]);
    t.tick();
    assert.deepEqual([t.game.state.phase, t.game.state.winner], ['ENDED', 'village']);
  });

  it('à deux avec un second loup, ou en couple avec le loup malade, le village ne gagne pas', () => {
    const pack = deal(options); // p0, p1 loups, p2 Chevalier, p3 villageois
    for (const seat of pack.seats.slice(4)) seat.alive = false;
    night(pack, { loups: { target: 'p2' } });
    pack.tick();
    assert.equal(pack.game.state.winner, null, 'il reste un loup sain');

    const pair = deal({ ...options, wolves: 1, roles: ['cupidon', 'chevalier'] }); // p0 loup, p1 Cupidon, p2 Chevalier
    for (const seat of pair.seats.slice(3)) seat.alive = false;
    night(pair, { cupidon: { target: 'p0', second: 'p1' }, loups: { target: 'p2' } });
    pair.tick();
    assert.equal(pair.game.state.winner, 'amoureux');
  });

  it('l’amour du loup malade le suit, et le Chasseur garde son tir avant la nuit', () => {
    const t = deal({ ...options, roles: ['cupidon', 'chasseur', 'chevalier'] }); // p2 Cupidon, p3 Chasseur, p4 Chevalier
    night(t, { cupidon: { target: 'p1', second: 'p3' }, loups: { target: 'p4' } });
    dusk(t);
    assert.deepEqual([t.seats[1]!.alive, t.seats[3]!.alive], [false, false]);
    t.tick();
    assert.equal(t.game.state.phase, 'HUNTER');
    t.game.act(t.seats[3]!, { t: 'act', turn: t.game.state.turn, kind: 'hunter', target: 'p5' });
    t.tick();
    assert.deepEqual([t.game.state.phase, t.game.state.night], ['NIGHT', 2]);
  });
});

describe('Idiot du village', () => {
  const options = { expected: 7, roles: ['idiot' as const] }; // p0 loup, p1 Idiot
  /** Tout le monde vote contre la même personne, qui vote contre le loup. */
  const vote = (t: ReturnType<typeof deal>, target: string) => {
    t.until('VOTE');
    const voters = t.seats.filter((seat) => t.game.actionFor(seat)?.kind === 'vote');
    for (const seat of voters) t.game.act(seat, { t: 'act', turn: t.game.state.turn, kind: 'vote', target: seat.id === target ? 'p0' : target });
    return voters.map(({ id }) => id);
  };

  it('condamné une fois : il survit sans vote, et le scrutin suivant n’attend plus sa réponse', () => {
    const t = deal(options);
    vote(t, 'p1');
    const [, fool] = t.seats;
    assert.deepEqual([t.game.state.phase, t.game.state.title, t.game.state.clips, fool!.alive], ['REPORT', 'Verdict', ['idiot'], true]);
    assert.match(t.game.state.history.at(-1)!.text, /Nom1 est l’Idiot du village/);
    t.tick();
    assert.equal(t.game.state.phase, 'NIGHT');
    const voters = vote(t, 'p1');
    assert.ok(!voters.includes('p1') && voters.length === 6);
    assert.deepEqual([t.game.state.phase, fool!.alive], ['REPORT', false], 'le dernier bulletin a clos le vote, la deuxième condamnation tue');
    assert.match(told(t.game).join('\n'), /Nom1 · 6 · Abstentions 0/);
  });

  it('les loups et le poison le tuent, même avant sa grâce', () => {
    const bitten = deal(options);
    night(bitten, { loups: { target: 'p1' } });
    assert.equal(bitten.seats[1]!.alive, false);
    const poisoned = deal({ expected: 7, roles: ['sorciere', 'idiot'] });
    night(poisoned, { sorciere: { save: false, target: 'p2' } });
    assert.equal(poisoned.seats[2]!.alive, false);
  });

  it('maire gracié : la mairie devient vacante, et il n’est plus éligible', () => {
    const t = deal({ ...options, electMayor: true });
    vote(t, 'p1');
    assert.equal(t.game.state.mayor, 'p1');
    vote(t, 'p1');
    assert.deepEqual([t.game.state.mayor, t.seats[1]!.alive], [null, true]);
    t.until('NIGHT');
    t.until('VOTE');
    assert.equal(t.game.state.ballot, 'election');
    assert.ok(!t.game.state.candidates.includes('p1'));
  });

  it('gracié et amoureux : personne ne meurt de chagrin', () => {
    const t = deal({ expected: 7, roles: ['cupidon', 'idiot'] });
    night(t, { cupidon: { target: 'p2', second: 'p4' } });
    t.until('VOTE');
    for (const seat of t.seats) t.game.act(seat, { t: 'act', turn: t.game.state.turn, ...(['p2', 'p4'].includes(seat.id) ? { kind: 'pass' } : { kind: 'vote', target: 'p2' }) } as Act);
    assert.deepEqual([t.seats[2]!.alive, t.seats[4]!.alive, t.game.state.clips], [true, true, ['idiot']]);
  });

  it('seul face au loup après sa grâce : la meute a gagné', () => {
    const t = deal(options);
    vote(t, 'p1');
    for (const seat of t.seats.slice(2)) seat.alive = false;
    t.tick();
    assert.equal(t.game.state.winner, 'loups');
  });
});

describe('Chien-loup', () => {
  const options = { expected: 7, roles: ['chien-loup' as const] }; // p0 loup, p1 Chien-loup
  const choose = (camp: 'village' | 'loups') => ({ 'chien-loup': { camp } });
  const own = ({ game, seats }: ReturnType<typeof deal>, seat: number) => {
    const view = personal(game, 'ABCD', seats[seat]!);
    assert.ok('role' in view);
    return { role: view.role, turned: view.turned, model: view.model };
  };

  it('premier appelé, une seule fois ; côté meute il chasse, même une fois seul loup, et rien de public ne change', () => {
    const t = deal(options);
    assert.deepEqual(t.game.state.current!.queue, ['chien-loup', 'loups', 'dawn']);
    night(t, choose('loups'));
    assert.deepEqual([own(t, 1), own(t, 0).turned, own(t, 2).turned], [{ role: 'chien-loup', turned: true, model: null }, false, false]);
    assert.doesNotMatch(JSON.stringify({ ...publicTable(t.game, 'ABCD', 'DEBATE'), roles: [] }), /turned|choisi la meute|Nom1 \(/i);
    t.until('VOTE');
    for (const seat of t.seats) t.game.act(seat, { t: 'act', turn: t.game.state.turn, kind: 'vote', target: seat.id === 'p0' ? 'p1' : 'p0' });
    t.tick();
    assert.deepEqual([t.game.state.phase, t.game.state.current!.queue], ['NIGHT', ['loups', 'dawn']], 'le village n’a pas gagné');
    t.wake('loups');
    const panel = nightPanel(t.game);
    assert.ok(panel.stage === 'acting');
    assert.deepEqual(panel.targets, ['p2', 'p3', 'p4', 'p5', 'p6']);
  });

  it('côté village ou sans réponse, il reste une proie et gagne avec le village', () => {
    for (const choices of [choose('village'), {}] as const) {
      const t = deal(options);
      night(t, choices);
      assert.equal(own(t, 1).turned, false);
      t.game.casualties(['p0'], 'Verdict');
      t.tick();
      assert.equal(t.game.state.winner, 'village');
    }
  });

  it('la Voyante voit sa carte, le Renard sent son camp', () => {
    for (const [camp, wolf] of [['loups', true], ['village', false]] as const) {
      const t = deal({ expected: 8, roles: ['voyante', 'renard', 'chien-loup'] }); // p3 Chien-loup
      t.wake('chien-loup');
      t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'chien-loup', camp });
      t.wake('voyante');
      t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'voyante', target: 'p3' });
      assert.deepEqual(nightPanel(t.game), { stage: 'vision', name: 'Nom3', role: 'chien-loup' });
      t.wake('renard');
      t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'renard', targets: ['p3', 'p4', 'p5'] });
      assert.deepEqual(nightPanel(t.game), { stage: 'vision', wolf });
    }
  });

  it('amoureux : son camp décide si le couple gagne seul ou avec les siens', () => {
    for (const [camp, lover, winner] of [['loups', 'p0', 'loups'], ['village', 'p0', 'amoureux'], ['loups', 'p3', 'amoureux'], ['village', 'p3', 'village']] as const) {
      const t = deal({ expected: 7, roles: ['cupidon', 'chien-loup'] }); // p1 Cupidon, p2 Chien-loup
      night(t, { ...choose(camp), cupidon: { target: 'p2', second: lover } });
      t.game.casualties(t.seats.map(({ id }) => id).filter((id) => id !== 'p2' && id !== lover), 'Verdict');
      t.tick();
      assert.equal(t.game.state.winner, winner, `${camp} avec ${lover}`);
    }
  });
});

describe('Enfant sauvage', () => {
  const options = { expected: 8, wolves: 2, roles: ['enfant-sauvage' as const] }; // p0, p1 loups, p2 Enfant sauvage
  const model = (target: string) => ({ 'enfant-sauvage': { target } });

  it('appelé la première nuit, après le lien ; il ne peut pas se prendre pour modèle', () => {
    const t = deal({ ...options, roles: ['cupidon', 'salvateur', 'enfant-sauvage'] });
    assert.deepEqual(t.game.state.current!.queue, ['cupidon', 'bond', 'enfant-sauvage', 'salvateur', 'loups', 'dawn']);
    t.wake('enfant-sauvage');
    const panel = nightPanel(t.game);
    assert.ok(panel.stage === 'acting');
    assert.deepEqual(panel.targets, ['p0', 'p1', 'p2', 'p3', 'p5', 'p6', 'p7']);
  });

  it('modèle dévoré : il chasse dès la nuit suivante ; seul son téléphone le sait', () => {
    const t = deal(options);
    night(t, { ...model('p5'), loups: { target: 'p5' } });
    const view = personal(t.game, 'ABCD', t.seats[2]!);
    assert.ok('role' in view);
    assert.deepEqual([view.role, view.turned, view.model], ['enfant-sauvage', true, 'Nom5']);
    const others = personal(t.game, 'ABCD', t.seats[3]!);
    assert.ok('role' in others);
    assert.deepEqual([others.turned, others.model], [false, null]);
    assert.doesNotMatch(t.game.state.text + told(t.game).join(), /sauvage|modèle|Nom2/i);
    sleep(t);
    t.wake('loups');
    const panel = nightPanel(t.game);
    assert.ok(panel.stage === 'acting');
    assert.deepEqual(panel.targets, ['p3', 'p4', 'p6', 'p7']);
  });

  it('dernier loup pris pour modèle : sa mort ne donne pas la victoire au village', () => {
    const t = deal({ ...options, wolves: 1 }); // p0 loup, p1 Enfant sauvage
    night(t, model('p0'));
    t.game.casualties(['p0'], 'Verdict');
    t.tick();
    assert.equal(t.game.state.winner, null);
    t.game.casualties(['p1'], 'Verdict');
    t.tick();
    assert.equal(t.game.state.winner, 'village');
  });

  it('modèle en vie, ou aucun modèle : il gagne avec le village', () => {
    for (const choices of [model('p5'), {}] as const) {
      const t = deal(options);
      night(t, choices);
      t.game.casualties(['p0', 'p1', 'p4'], 'Verdict');
      t.tick();
      assert.equal(t.game.state.winner, 'village');
    }
  });

  it('à deux avec un loup malade qui est son modèle : la rouille le fait changer de camp, et la meute gagne', () => {
    const t = deal({ expected: 6, wolves: 1, roles: ['chevalier', 'enfant-sauvage'] }); // p1 Chevalier, p2 Enfant sauvage
    for (const seat of t.seats.slice(3)) seat.alive = false;
    night(t, { ...model('p0'), loups: { target: 'p1' } });
    t.until('ENDED');
    assert.deepEqual([t.seats[0]!.alive, t.game.state.winner], [false, 'loups']);
  });
});

describe('Ange', () => {
  const options = { expected: 7, wolves: 1, roles: ['ange' as const] }; // p0 loup, p1 Ange
  /** Vote d'ouverture : tout le monde contre la même personne. */
  const verdict = (t: ReturnType<typeof deal>, target: string) => {
    t.until('VOTE');
    for (const seat of t.game.players.alive()) t.game.act(seat, { t: 'act', turn: t.game.state.turn, kind: 'vote', target: seat.id !== target ? target : target === 'p0' ? 'p1' : 'p0' });
  };

  it('la partie commence par un débat et un vote, sans élection ; condamné, il gagne et tout s’arrête', () => {
    const t = deal({ ...options, electMayor: true });
    assert.deepEqual([t.game.state.phase, t.game.state.night, t.game.state.clips], ['DEBATE', 0, ['firstDay', 'debate']]);
    verdict(t, 'p1');
    assert.match(told(t.game).join('\n'), /Avant la nuit 1 · vote — .*\nAvant la nuit 1 · Hors jeu — Nom1/);
    t.tick();
    assert.deepEqual([t.game.state.phase, t.game.state.winner, t.game.state.clips], ['ENDED', 'ange', ['ange']]);
    assert.match(t.game.state.text, /^Nom1 était l’Ange\./);
  });

  it('mort la première nuit, quelle qu’en soit la cause, il gagne ; sauvé, il ne gagne pas', () => {
    const cases = [
      [{ loups: { target: 'p2' } }, 'ange'], [{ sorciere: { save: false, target: 'p2' } }, 'ange'],
      [{ loups: { target: 'p2' }, sorciere: { save: true, target: null } }, null],
    ] as const;
    for (const [choices, winner] of cases) {
      const t = deal({ ...options, roles: ['sorciere', 'ange'] }); // p1 Sorcière, p2 Ange
      t.until('NIGHT');
      night(t, choices);
      t.tick();
      assert.equal(t.game.state.winner, winner);
    }
  });

  it('dès le vote du jour 1, sa mort ne vaut plus rien : il joue avec le village', () => {
    const t = deal(options);
    t.until('NIGHT');
    night(t, {});
    verdict(t, 'p1');
    assert.equal(t.seats[1]!.alive, false);
    t.tick();
    assert.deepEqual([t.game.state.phase, t.game.state.winner], ['NIGHT', null]);
    t.game.casualties(['p0'], 'Verdict');
    t.tick();
    assert.equal(t.game.state.winner, 'village');
  });

  it('en couple, sa mort au premier tour les fait gagner tous les deux, même si c’est l’autre qu’on attaque', () => {
    for (const target of ['p2', 'p4']) {
      const t = deal({ ...options, roles: ['cupidon', 'ange'] }); // p1 Cupidon, p2 Ange
      t.until('NIGHT');
      night(t, { cupidon: { target: 'p2', second: 'p4' }, loups: { target } });
      t.tick();
      assert.equal(t.game.state.winner, 'amoureux');
      assert.match(t.game.state.text, /Nom2 était l’Ange et aimait Nom4\./);
    }
  });

  it('dernier loup condamné au vote d’ouverture : le village gagne avant la première nuit', () => {
    const t = deal(options);
    verdict(t, 'p0');
    t.tick();
    assert.equal(t.game.state.winner, 'village');
  });
});

describe('Voleur', () => {
  const options = { expected: 7, wolves: 2, roles: ['voleur' as const] }; // p0, p1 loups, p2 Voleur
  const take = (card: 0 | 1 | null) => ({ voleur: { card } });
  /** Pose les cartes écartées avant le premier appel. */
  const aside = (t: ReturnType<typeof deal>, ...cards: Role[]) => { t.game.state.aside = cards; return t; };

  it('deux villageois de plus dans le paquet, deux cartes écartées, et au moins un loup accessible', () => {
    const config = configure({ ...setup, expected: 7, roles: ['voleur', 'voyante'] });
    const random = seeded(4);
    let wolfless = 0;
    for (let i = 0; i < 3000; i++) {
      const { hands, aside } = dealCards(config, random);
      assert.deepEqual([hands.length, aside.length], [7, 2]);
      assert.deepEqual([...hands, ...aside].sort(), deckOf(config).sort());
      assert.ok(hands.includes('loup-garou') || (hands.includes('voleur') && aside.includes('loup-garou')));
      if (!hands.includes('loup-garou')) wolfless++;
    }
    assert.ok(wolfless > 300, 'le Voleur doit parfois faire entrer le loup');
    assert.deepEqual(dealCards(configure(setup), random).aside, []);
  });

  it('il joue la carte prise dès la même nuit, et son ancienne carte n’est pas rappelée', () => {
    const t = aside(deal(options), 'voyante', 'villageois');
    assert.deepEqual(t.game.state.current!.queue, ['voleur', 'loups', 'dawn']);
    t.wake('voleur');
    assert.deepEqual(nightPanel(t.game), { stage: 'acting', kind: 'voleur', targets: [], cards: ['voyante', 'villageois'], must: false });
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'voleur', card: 0 });
    assert.deepEqual([t.seats[2]!.role, t.game.state.aside], ['voyante', ['voleur', 'villageois']]);
    assert.doesNotMatch(told(t.game).join(), /voleur|voyante/i);
  });

  it('un rôle pris est appelé après lui ; un rôle resté de côté est appelé aussi, mais personne n’ouvre l’écran', () => {
    const roles = ['voyante', 'salvateur', 'voleur'] as const;
    const t = deal({ expected: 9, wolves: 1, roles: [...roles] });
    // Voyante et Salvateur écartés, deux villageois à leur place.
    t.seats[1]!.role = t.seats[2]!.role = 'villageois';
    aside(t, 'voyante', 'salvateur');
    t.wake('voleur');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'voleur', card: 0 });
    t.wake('voyante');
    assert.equal(nightPanel(t.game).stage, 'acting');
    t.wake('salvateur');
    assert.deepEqual(nightPanel(t.game), { stage: 'waiting' }, 'le même écran qu’un rôle qui ne répond pas');
    t.until('REPORT');
    t.until('DEBATE');
    t.until('NIGHT');
    t.tick();
    assert.equal(t.game.state.current!.step, 'voyante');
    assert.deepEqual(t.game.state.current!.queue, ['salvateur', 'loups', 'dawn']);
  });

  it('choix imposé : deux loups écartés, ou aucun loup distribué ; sans réponse, il devient loup', () => {
    for (const [wolves, cards, wolf] of [[2, ['loup-garou', 'loup-garou'], 0], [1, ['villageois', 'loup-garou'], 1]] as const) {
      for (const answer of [true, false]) {
        const t = aside(deal({ ...options, wolves }), ...cards);
        t.seats.forEach((seat) => { if (seat.role === 'loup-garou') seat.role = 'villageois'; });
        const thief = t.seats[wolves]!;
        if (answer) {
          t.wake('voleur');
          for (const card of [null, ...(wolf ? [0 as const] : [])]) {
            assert.throws(() => t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'voleur', card }),
              (error) => error instanceof GameError && error.code === 'BAD_TARGET');
          }
          t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'voleur', card: wolf });
        }
        t.wake('loups');
        assert.deepEqual([thief.role, nightPanel(t.game).stage], ['loup-garou', 'acting']);
        sleep(t);
        assert.equal(nightCalls(t.game).some(({ kind }) => kind === 'voleur'), !answer, 'absent, il reste appelé : rien ne dit qu’un loup lui a été donné');
      }
    }
  });

  it('sans rien prendre, il reste Voleur et gagne avec le village', () => {
    for (const choices of [take(null), {}] as const) {
      const t = aside(deal(options), 'loup-garou', 'voyante');
      night(t, choices);
      assert.equal(t.seats[2]!.role, 'voleur');
      t.game.casualties(['p0', 'p1'], 'Verdict');
      t.tick();
      assert.equal(t.game.state.winner, 'village');
    }
  });

  it('avec l’Ange : prise la première nuit, sa carte le fait gagner jusqu’au matin, puis plus du tout', () => {
    const angel = () => {
      const t = deal({ expected: 8, wolves: 2, roles: ['voleur', 'ange'] }); // p2 Voleur, p3 Ange
      t.seats[3]!.role = 'villageois';
      aside(t, 'ange', 'villageois');
      t.until('NIGHT');
      return t;
    };
    const early = angel();
    night(early, { ...take(0), loups: { target: 'p2' } });
    early.tick();
    assert.equal(early.game.state.winner, 'ange');
    const late = angel();
    night(late, take(0));
    sleep(late);
    night(late, { loups: { target: 'p2' } });
    late.tick();
    assert.deepEqual([late.seats[2]!.role, late.seats[2]!.alive, late.game.state.winner], ['ange', false, null]);
  });

  it('avec l’Ange et aucun loup distribué : le village attend que le Voleur ait joué, sauf s’il est mort', () => {
    for (const [target, winner] of [['p3', null], ['p1', 'village']] as const) {
      const t = deal({ expected: 7, wolves: 1, roles: ['voleur', 'ange'] }); // p1 Voleur, p2 Ange
      t.seats[0]!.role = 'villageois';
      aside(t, 'loup-garou', 'villageois');
      t.game.casualties([target], 'Verdict');
      t.game.state.afterDeaths = 'NIGHT';
      t.tick();
      assert.equal(t.game.state.winner, winner);
    }
  });
});

describe('Loup blanc', () => {
  const options = { expected: 8, wolves: 2, roles: ['loup-blanc' as const] }; // p0, p1 loups, p2 Loup blanc
  const survivors = (t: ReturnType<typeof deal>, ...ids: string[]) => {
    t.game.casualties(t.game.players.alive().map(({ id }) => id).filter((id) => !ids.includes(id)), 'Verdict');
    t.tick();
    return t.game.state.winner;
  };

  it('il chasse avec la meute, puis seul les nuits paires, contre un autre loup ou personne', () => {
    const t = deal(options);
    assert.deepEqual(t.game.state.current!.queue, ['loups', 'dawn']);
    night(t, {});
    sleep(t);
    assert.deepEqual(t.game.state.current!.queue, ['loups', 'loup-blanc', 'dawn']);
    t.wake('loups');
    const prey = nightPanel(t.game);
    assert.ok(prey.stage === 'acting');
    assert.deepEqual(prey.targets, ['p3', 'p4', 'p5', 'p6', 'p7'], 'la meute ne peut pas le choisir');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'loups', target: 'p3' });
    t.wake('loup-blanc');
    assert.deepEqual(nightPanel(t.game), { stage: 'acting', kind: 'loup-blanc', targets: ['p0', 'p1'] });
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'loup-blanc', target: 'p0' });
    t.until('REPORT');
    assert.deepEqual([t.seats[0]!.alive, t.seats[3]!.alive], [false, false], 'deux attaques distinctes');
    sleep(t);
    assert.ok(!t.game.state.current!.queue.includes('loup-blanc'));
    night(t, {});
    sleep(t);
    night(t, { 'loup-blanc': { target: null } });
    assert.equal(t.seats[1]!.alive, true);
  });

  it('la Sorcière ne voit pas sa cible, et le Salvateur ne la protège pas', () => {
    const t = deal({ ...options, expected: 9, roles: ['salvateur', 'sorciere', 'loup-blanc'] }); // p2, p3, p4 Loup blanc
    night(t, {});
    sleep(t);
    t.wake('salvateur');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'salvateur', target: 'p0' });
    t.wake('loup-blanc');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'loup-blanc', target: 'p0' });
    t.wake('sorciere');
    const panel = nightPanel(t.game);
    assert.ok(panel.stage === 'acting' && panel.kind === 'sorciere');
    assert.deepEqual([panel.victim, panel.life], [null, false]);
    t.until('REPORT');
    assert.equal(t.seats[0]!.alive, false);
  });

  it('il gagne seul ; tant qu’il vit, ni le village ni la meute ne gagnent ; sans lui, la meute gagne normalement', () => {
    const start = () => { const t = deal(options); t.until('REPORT'); return t; };
    assert.equal(survivors(start(), 'p2'), 'loup-blanc');
    assert.equal(survivors(start(), 'p2', 'p4'), 'loup-blanc', 'face à une dernière proie, plus rien ne l’arrête');
    assert.equal(survivors(start(), 'p2', 'p4', 'p5'), null);
    assert.equal(survivors(start(), 'p0', 'p1'), 'loups');
    const last = start();
    assert.equal(survivors(last, 'p0', 'p2'), null, 'à deux avec un loup, la partie continue');
    last.until('DEBATE');
    last.until('NIGHT');
    assert.deepEqual(last.game.state.current!.queue, ['loup-blanc', 'dawn'], 'la meute n’a plus de proie');
    assert.deepEqual(nightCalls(last.game).map(({ kind }) => kind), ['loup-blanc'], 'le suivi ne l’annonce pas');
    night(last, { 'loup-blanc': { target: 'p0' } });
    last.tick();
    assert.equal(last.game.state.winner, 'loup-blanc');
  });

  it('en couple, il gagne à deux quel que soit le rôle de l’autre, et ne peut pas la viser', () => {
    for (const lover of ['p0', 'p6']) {
      const t = deal({ ...options, roles: ['cupidon', 'loup-blanc'] }); // p2 Cupidon, p3 Loup blanc
      night(t, { cupidon: { target: 'p3', second: lover } });
      sleep(t);
      t.wake('loup-blanc');
      const panel = nightPanel(t.game);
      assert.ok(panel.stage === 'acting');
      assert.deepEqual(panel.targets, ['p0', 'p1'].filter((id) => id !== lover));
      t.until('REPORT');
      assert.equal(survivors(t, 'p3', lover), 'amoureux');
    }
  });

  it('il compte parmi les loups : minorité à la création, rouille du Chevalier', () => {
    assert.throws(() => deal({ expected: 6, wolves: 2, roles: ['loup-blanc'] }), (error) => error instanceof GameError && error.code === 'TOO_MANY_WOLVES');
    const t = deal({ expected: 7, wolves: 1, roles: ['chevalier', 'loup-blanc'] }); // p0 loup, p1 Chevalier, p2 Loup blanc ; le tirage prend le dernier
    night(t, { loups: { target: 'p1' } });
    t.until('NIGHT');
    assert.deepEqual([t.seats[0]!.alive, t.seats[2]!.alive], [true, false]);
  });
});

describe('Extension sans toucher au moteur', () => {
  const [first, second, third] = ['p2', 'p3', 'p4'];

  it('restriction de vote : la même règle retire le nom du bulletin et refuse la commande', () => {
    const pact: RuleModule = {
      id: 'essai-pacte', active: always, create: () => ({ forbids: (voter, target) => voter.id === first && target.id === second }),
    };
    const { game, seats, until } = deal({}, [...RULES, pact]);
    until('VOTE');
    const targets = (player: Player) => { const action = game.actionFor(player); return action?.kind === 'vote' ? action.targets : []; };
    const [, , voter, , other] = seats as [Player, Player, Player, Player, Player];
    assert.ok(!targets(voter).includes(second!));
    assert.ok(targets(other).includes(second!));
    const vote = (player: Player) => game.act(player, { t: 'act', turn: game.state.turn, kind: 'vote', target: second! });
    assert.throws(() => vote(voter), (error) => error instanceof GameError && error.code === 'BAD_TARGET');
    assert.equal(vote(other), 'all');
  });

  it('condition de victoire : son rang la place avant ou après les autres', () => {
    const early = (rank: number): RuleModule => ({
      id: 'essai-victoire', active: always, create: () => ({ victory: { rank, winner: (alive) => (alive.length === 4 ? 'loups' : null) } }),
    });
    const winner = (rank: number) => {
      const { game, until } = deal({}, [...RULES, early(rank)]);
      until('VOTE');
      const [wolf, ...others] = game.players.all() as [Player, ...Player[]];
      game.act(wolf, { t: 'act', turn: game.state.turn, kind: 'vote', target: others[0]!.id });
      for (const player of others) game.act(player, { t: 'act', turn: game.state.turn, kind: 'vote', target: wolf.id });
      until('ENDED');
      return game.state.winner;
    };
    assert.equal(winner(5), 'loups');
    assert.equal(winner(35), 'village');
  });

  it('morts en chaîne : chacune entraîne la suivante et n’est annoncée qu’une fois', () => {
    const chain: RuleModule = {
      id: 'essai-chaine', active: always,
      create: () => ({ drags: (dead) => (dead.has(second!) ? [third!, first!] : dead.has(first!) ? [second!, first!] : []) }),
    };
    const { game, wake, until } = deal({}, [...RULES, chain]);
    wake('loups');
    game.nightInput({ t: 'night_input', turn: game.state.turn, kind: 'loups', target: first! });
    until('REPORT');
    assert.deepEqual(game.players.alive().map(({ id }) => id), ['p0', 'p1']);
    assert.equal(game.state.history.at(-1)!.text.match(/Nom/g)?.length, 3);
  });
});

describe('Dénouement', () => {
  /** Partie à l'aube de la première nuit, sans mort, où il ne reste que ces places. `evening` : après le vote. */
  function endgame(options: Partial<GameSetup>, alive: string[], { mayor = null as string | null, evening = false, choices = {} } = {}) {
    const t = deal(options);
    night(t, choices);
    for (const seat of t.seats) seat.alive = alive.includes(seat.id);
    Object.assign(t.game.state, { mayor, ...(evening && { afterDeaths: 'NIGHT' }) });
    t.tick();
    return t.game.state;
  }
  const plain = { expected: 7, wolves: 2, electMayor: true }; // p0 et p1 loups

  it('un contre un : le maire décide, et sans maire la meute gagne', () => {
    const issue = (mayor: string | null) => endgame(plain, ['p0', 'p4'], { mayor }).winner;
    assert.deepEqual([issue('p4'), issue('p0'), issue(null)], ['village', 'loups', 'loups']);
  });

  it('un contre un à la tombée de la nuit : la meute frappe avant le vote, même face au maire', () => {
    assert.equal(endgame(plain, ['p0', 'p4'], { mayor: 'p4', evening: true }).winner, 'loups');
  });

  it('la partie continue tant que le village garde une chance', () => {
    assert.equal(endgame(plain, ['p0', 'p4', 'p5']).winner, null, 'un contre deux');
    assert.equal(endgame(plain, ['p0', 'p1', 'p4', 'p5'], { mayor: 'p4' }).winner, null, 'deux contre deux, maire du village');
    assert.equal(endgame(plain, ['p0', 'p1', 'p4', 'p5'], { mayor: 'p0' }).winner, 'loups', 'deux contre deux, maire loup');
    assert.equal(endgame(plain, ['p0', 'p1', 'p4'], { mayor: 'p4' }).winner, 'loups', 'un maire minoritaire ne tranche plus rien');
  });

  for (const role of ['sorciere', 'salvateur', 'chasseur', 'chevalier', 'marionnettiste'] as const) {
    it(`${role} en vie peut encore tout changer, une fois mort la partie s’arrête`, () => {
      const options = { ...plain, roles: [role] }; // p2 le rôle
      for (const evening of [false, true]) {
        assert.equal(endgame(options, ['p0', 'p2'], { evening }).winner, null);
        assert.equal(endgame(options, ['p0', 'p4'], { evening }).winner, 'loups');
      }
    });
  }

  it('un pouvoir épuisé ne retient plus la partie', () => {
    assert.equal(endgame({ ...plain, roles: ['marionnettiste'] }, ['p0', 'p2'], { choices: { loups: { target: 'p2' } } }).winner, 'loups');
    const potions = { loups: { target: 'p4' }, sorciere: { save: true, target: 'p5' } };
    assert.equal(endgame({ ...plain, roles: ['sorciere'] }, ['p0', 'p2'], { choices: potions }).winner, 'loups');
  });

  it('un loup amoureux de sa proie ou modèle de l’Enfant sauvage : la partie continue', () => {
    const couple = { cupidon: { target: 'p0', second: 'p4' } };
    assert.equal(endgame({ ...plain, roles: ['cupidon'] }, ['p0', 'p1', 'p4', 'p5'], { choices: couple }).winner, null);
    const model = { 'enfant-sauvage': { target: 'p0' } };
    assert.equal(endgame({ ...plain, roles: ['enfant-sauvage'] }, ['p0', 'p2'], { mayor: 'p2', choices: model }).winner, null);
  });

  it('avant la première nuit, rien n’est joué', () => {
    const t = deal({ expected: 3, roles: ['ange'] });
    assert.equal(t.game.state.phase, 'DEBATE');
    for (const seat of t.seats) seat.alive = seat.id !== 'p2';
    Object.assign(t.game.state, { afterDeaths: 'NIGHT', phase: 'REPORT', until: 0 });
    t.tick();
    assert.deepEqual([t.game.state.phase, t.game.state.winner], ['NIGHT', null]);
  });
});

describe('« Moi » : où en est son pouvoir', () => {
  const notes = ({ game, seats }: ReturnType<typeof deal>, role: Role) => {
    const view = personal(game, 'ABCD', seats.find((p) => p.role === role)!);
    assert.ok('role' in view);
    return view.notes;
  };

  it('Voyante, Sorcière, Salvateur et Renard retrouvent ce qu’ils ont fait', () => {
    const t = deal({ expected: 9, roles: ['voyante', 'sorciere', 'salvateur', 'renard'] });
    const id = (role: Role) => t.seats.find((p) => p.role === role)!.id;
    const name = (role: Role) => t.seats.find((p) => p.role === role)!.name;
    night(t, { voyante: { target: 'p0' }, renard: { targets: [id('voyante'), id('sorciere'), id('salvateur')] }, salvateur: { target: id('voyante') }, loups: { target: 'p8' }, sorciere: { save: true, target: null } });
    assert.deepEqual(notes(t, 'voyante'), ['Nuit 1 · Nom0 : Loup-garou.']);
    assert.deepEqual(notes(t, 'sorciere'), ['Potion de vie : déjà utilisée.', 'Potion de mort : il t’en reste une.']);
    assert.match(notes(t, 'salvateur')[0]!, new RegExp(`protégé ${name('voyante')}\\.`));
    assert.deepEqual(notes(t, 'renard'), ['Tu as perdu ton flair.', `Nuit 1 · ${name('voyante')}, ${name('sorciere')}, ${name('salvateur')} : aucun loup.`]);
    assert.deepEqual(notes(t, 'villageois'), [], 'rien à dire de plus à un villageois');
    sleep(t);
    t.until('REPORT');
    assert.match(notes(t, 'salvateur')[0]!, /n’importe qui/, 'une nuit sans choix libère tout le monde');
  });

  it('la meute se connaît après son premier réveil, un nouveau loup au réveil suivant', () => {
    const t = deal({ expected: 9, wolves: 2, roles: ['enfant-sauvage'] });
    t.until('NIGHT');
    const own = (seat: number) => { const view = personal(t.game, 'ABCD', t.seats[seat]!); assert.ok('role' in view); return view.notes; };
    night(t, { 'enfant-sauvage': { target: 'p8' } });
    assert.deepEqual([own(0), own(1), own(2)], [['Ta meute : Nom1.'], ['Ta meute : Nom0.'], []]);
    t.game.casualties(['p8'], 'Verdict');
    assert.deepEqual(own(2), ['Tu rencontreras la meute à son prochain réveil.']);
    assert.deepEqual(own(0), ['Ta meute : Nom1.'], 'la meute ne l’apprend pas avant');
    t.until('NIGHT');
    t.until('REPORT');
    assert.deepEqual([own(0), own(2)], [['Ta meute : Nom1, Nom2.'], ['Ta meute : Nom0, Nom1.']]);
  });

  it('avant le premier réveil, personne ne connaît la meute', () => {
    const t = deal({ expected: 7, wolves: 2, roles: ['ange'] });
    assert.equal(t.game.state.phase, 'DEBATE', 'l’Ange ouvre par un débat');
    assert.deepEqual(notes(t, 'loup-garou'), ['Tu rencontreras la meute à son prochain réveil.']);
    assert.deepEqual(notes(t, 'ange'), ['Essaie de mourir avant la fin du premier matin.']);
    t.until('NIGHT');
    t.until('REPORT');
    assert.deepEqual(notes(t, 'ange'), ['Trop tard : tu joues avec le village.']);
    const shot = deal({ expected: 7, roles: ['ange', 'chasseur'] });
    shot.until('NIGHT');
    night(shot, { loups: { target: shot.seats.find((p) => p.role === 'chasseur')!.id } });
    assert.deepEqual(notes(shot, 'ange'), ['Essaie de mourir avant la fin du premier matin.'], 'le Chasseur peut encore le viser');
  });

  it('le Loup blanc sait dans combien de nuits il tue', () => {
    const t = deal({ expected: 9, wolves: 2, roles: ['loup-blanc'] });
    const mine = () => notes(t, 'loup-blanc').find((note) => /nuit/i.test(note))!;
    t.until('REPORT');
    assert.match(mine(), /La nuit prochaine/);
    sleep(t);
    t.until('REPORT');
    assert.match(mine(), /Dans 2 nuits/);
  });

  it('Cupidon, Idiot et Marionnettiste, puis plus rien pour un mort', () => {
    const t = deal({ expected: 9, roles: ['cupidon', 'idiot', 'marionnettiste'] });
    const puppet = t.seats.find((p) => p.role === 'marionnettiste')!;
    const fool = t.seats.find((p) => p.role === 'idiot')!;
    night(t, { cupidon: { target: 'p7', second: 'p8' }, loups: { target: puppet.id } });
    assert.deepEqual(notes(t, 'cupidon'), ['Tes amoureux : Nom7 et Nom8.']);
    assert.deepEqual(notes(t, 'marionnettiste'), ['Ta marionnette est brisée. Tu ne parles plus.']);
    assert.deepEqual(notes(t, 'idiot'), ['Le village peut encore t’épargner une fois.']);
    t.game.condemn(fool.id);
    assert.deepEqual(notes(t, 'idiot'), ['Le village t’a déjà épargné. Tu ne votes plus.']);
    t.game.casualties([puppet.id], 'Verdict');
    assert.deepEqual(notes(t, 'marionnettiste'), []);
  });
});

describe('Choix de la première nuit : une absence ne coûte pas son pouvoir', () => {
  const ROLES_ONCE = ['voleur', 'chien-loup', 'cupidon', 'enfant-sauvage'] as const;
  const answers = { voleur: { card: null }, 'chien-loup': { camp: 'village' }, cupidon: { target: 'p7', second: 'p8' }, 'enfant-sauvage': { target: 'p8' } };
  const called = (t: ReturnType<typeof deal>) => t.game.state.current!.queue.filter((step) => step in answers);
  const own = (t: ReturnType<typeof deal>, role: Role) => {
    const view = personal(t.game, 'ABCD', t.seats.find((p) => p.role === role)!);
    assert.ok('role' in view);
    return view;
  };

  it('sans réponse, chacun est rappelé chaque nuit ; une fois la réponse donnée, plus jamais', () => {
    const t = deal({ expected: 9, roles: [...ROLES_ONCE] });
    assert.deepEqual(called(t), ROLES_ONCE);
    night(t, {});
    for (const role of ROLES_ONCE) {
      assert.match(own(t, role).notes[0]!, /pas encore choisi/, role);
      assert.equal(own(t, role).pending, true, 'sa carte n’annonce pas un choix qu’il n’a pas fait');
    }
    sleep(t);
    assert.deepEqual(called(t), ROLES_ONCE);
    night(t, answers);
    for (const role of ROLES_ONCE) assert.deepEqual([own(t, role).pending, own(t, role).notes.some((note) => /pas encore/.test(note))], [false, false], role);
    sleep(t);
    assert.deepEqual(called(t), []);
  });

  it('une personne morte n’est pas rappelée ; une carte écartée l’est, et rien ne dit si le Voleur l’a prise', () => {
    const t = deal({ expected: 9, roles: ['voleur', 'cupidon', 'chien-loup'] });
    const [cupid, dog] = (['cupidon', 'chien-loup'] as const).map((role) => t.seats.find((p) => p.role === role)!);
    t.game.state.aside = ['cupidon', 'villageois'];
    cupid!.role = 'villageois';
    night(t, { loups: { target: dog!.id } });
    sleep(t);
    assert.deepEqual(called(t), ['voleur', 'cupidon'], 'le Chien-loup est mort');
    t.wake('voleur');
    const calls = () => nightCalls(t.game).map(({ kind }) => kind);
    const before = calls();
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'voleur', card: 0 });
    assert.deepEqual(calls(), before, 'prise ou non, la carte écartée figurait déjà dans le suivi');
    t.wake('cupidon');
    assert.equal(t.game.state.night, 2, 'le Voleur joue sa nouvelle carte la nuit même');
  });

  it('nuit sur les téléphones : un rôle écarté dure autant qu’un rôle distribué qui ne répond pas, même après un échange d’office', () => {
    /** Suite des écrans de la tablette pour cet appel, avec leur durée. */
    const shown = (t: ReturnType<typeof deal>, step: string) => {
      const { state } = t.game;
      while (state.current?.step !== step) t.tick();
      const screens: [string, number][] = [];
      for (; state.current?.step === step; t.tick()) screens.push([state.current.stage, state.until! - t.now()]);
      return screens;
    };
    const table = (...cards: Role[]) => {
      const t = deal({ expected: 9, wolves: 2, roles: ['voleur', 'voyante'], phones: true });
      t.game.state.aside = cards;
      if (cards.includes('voyante')) t.seats.find((p) => p.role === 'voyante')!.role = 'villageois';
      return t;
    };
    const silent = [['calling', 15_000], ['acting', 45_000], ['covered', 5_000]];
    for (const cards of [['voyante', 'villageois'], ['villageois', 'villageois']] as const) assert.deepEqual(shown(table(...cards), 'voyante'), silent, cards[0]);
    const forced = table('loup-garou', 'loup-garou');
    for (const night of [1, 2]) {
      assert.deepEqual(shown(forced, 'voleur'), silent, `nuit ${night}`);
      assert.ok(!forced.seats.some((p) => p.role === 'voleur'), 'changé d’office dès la première nuit');
      if (night === 1) sleep(forced);
    }
  });

  it('un loup seul avec son amour n’a personne à manger : on ne l’appelle pas', () => {
    const t = deal({ expected: 3, roles: ['cupidon'] });
    night(t, { loups: { target: 'p2' } });
    sleep(t);
    t.wake('cupidon');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'cupidon', target: 'p0', second: 'p1' });
    t.until('BOND');
    assert.deepEqual(t.game.state.current!.queue, ['dawn']);
    t.until('ENDED');
    assert.equal(t.game.state.winner, 'amoureux');
  });

  it('Cupidon répond la deuxième nuit : ses amoureux l’apprennent cette nuit-là, et personne n’est réveillé ensuite', () => {
    const t = deal({ expected: 9, roles: ['cupidon'] });
    night(t, {});
    sleep(t);
    assert.ok(!t.game.state.current!.queue.includes('bond'));
    t.wake('cupidon');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'cupidon', target: 'p7', second: 'p8' });
    t.until('BOND');
    assert.equal(t.game.state.night, 2);
    const view = personal(t.game, 'ABCD', t.seats[7]!);
    assert.ok('role' in view);
    assert.equal(view.partner, 'Nom8');
    sleep(t);
    assert.ok(!t.game.state.current!.queue.includes('bond'));
  });

  it('reconnaissance tardive : chacun lit ce qui vaut encore cette nuit-là', () => {
    const t = deal({ expected: 10, wolves: 2, roles: ['cupidon', 'loup-blanc', 'salvateur', 'ange'] });
    const angel = t.seats.find((p) => p.role === 'ange')!;
    t.until('NIGHT');
    night(t, { salvateur: { target: 'p8' } });
    sleep(t);
    t.wake('cupidon');
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'cupidon', target: angel.id, second: 'p8' });
    t.until('BOND');
    assert.match(own(t, 'salvateur').notes[0]!, /tu as protégé Nom8/);
    assert.match(own(t, 'loup-blanc').notes.join(), /Cette nuit, tu pourras tuer/);
    assert.equal(own(t, 'ange').pending, false);
    assert.deepEqual(own(t, 'ange').notes, ['Trop tard : mourir ne te fait plus gagner.']);
  });

  it('sans réponse, le Chien-loup et l’Enfant sauvage peuvent encore rejoindre la meute : rien n’est joué', () => {
    const outcome = (role: 'chien-loup' | 'enfant-sauvage', choices: Record<string, object>) => {
      const t = deal({ expected: 7, roles: [role] });
      night(t, choices);
      for (const seat of t.seats) seat.alive = seat.id === 'p0' || seat.role === role;
      t.tick();
      return t.game.state.winner;
    };
    assert.deepEqual([outcome('chien-loup', {}), outcome('chien-loup', { 'chien-loup': { camp: 'village' } })], [null, 'loups']);
    assert.deepEqual([outcome('enfant-sauvage', {}), outcome('enfant-sauvage', { 'enfant-sauvage': { target: 'p6' } })], [null, 'loups']);
  });
});

describe('L’histoire : sans nom le matin, avec les noms une fois la partie finie', () => {
  const history = (t: ReturnType<typeof deal>, phase: 'REPORT' | 'DEBATE' | 'ENDED' = 'REPORT') => publicTable(t.game, 'ABCD', phase).history;
  const everyone = ['voleur', 'chien-loup', 'cupidon', 'voyante', 'renard', 'enfant-sauvage', 'salvateur', 'sorciere', 'loup-blanc'] as const;
  const choices = {
    voleur: { card: null }, 'chien-loup': { camp: 'loups' }, cupidon: { target: 'p10', second: 'p11' }, voyante: { target: 'p0' },
    renard: { targets: ['p9', 'p10', 'p11'] }, 'enfant-sauvage': { target: 'p10' }, salvateur: { target: 'p11' }, loups: { target: 'p11' },
    sorciere: { save: false, target: 'p12' },
  };

  it('chaque rôle dit ce qu’il a fait, et aucun nom ne quitte le serveur avant la fin', () => {
    const t = deal({ expected: 14, roles: [...everyone] });
    const at = (role: Role) => t.seats.find((p) => p.role === role)!.name;
    const [dog, white] = [at('chien-loup'), at('loup-blanc')];
    night(t, choices);
    const [dawn] = history(t);
    assert.deepEqual(dawn!.details, [
      'Le Voleur a fait son choix.', 'Le Chien-loup a choisi son camp.', 'Cupidon a créé un couple.', 'La Voyante a regardé une carte.',
      'Le Renard a flairé trois personnes.', 'L’Enfant sauvage a choisi un modèle.', 'La meute a attaqué.', 'La Sorcière a tué.', 'Le Salvateur a sauvé quelqu’un de la meute.',
    ]);
    const sent = [publicTable(t.game, 'ABCD', 'REPORT'), tabletTable(t.game, 'ABCD'), ...t.seats.map((p) => personal(t.game, 'ABCD', p))];
    assert.doesNotMatch(JSON.stringify(sent.map((view) => ('table' in view ? view.table : view))), /named|Nom\d+ \(|a attaqué Nom|a uni/);

    for (const seat of t.seats) seat.alive = false;
    t.tick();
    assert.equal(t.game.state.phase, 'ENDED');
    const [finale] = history(t, 'ENDED');
    for (const line of [`${dog} (Chien-loup) a choisi la meute.`, `${at('cupidon')} (Cupidon) a uni Nom10 et Nom11.`, `${at('voyante')} (Voyante) a vu la carte de Nom0 : Loup-garou.`,
      `La meute (Nom0, ${[dog, white].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3))).join(', ')}) a attaqué Nom11.`,
      `${at('salvateur')} (Salvateur) a sauvé Nom11 de la meute.`, `${at('sorciere')} (Sorcière) a empoisonné Nom12.`]) {
      assert.ok(finale!.details.includes(line), `${line}\n${finale!.details.join('\n')}`);
    }
  });

  it('une nuit sans réponse, une protection inutile, un Loup blanc qui s’abstient', () => {
    const t = deal({ expected: 9, wolves: 2, roles: ['salvateur', 'loup-blanc', 'sorciere'] });
    night(t, { salvateur: { target: 'p8' }, loups: { target: 'p7' }, sorciere: { save: true, target: null } });
    assert.deepEqual(history(t).at(-1)!.details, ['La meute a attaqué.', 'La Sorcière a utilisé sa potion de vie.', 'Le Salvateur a veillé sur quelqu’un.']);
    sleep(t);
    night(t, { 'loup-blanc': { target: null }, sorciere: { save: false, target: null } });
    assert.deepEqual(history(t).at(-1)!.details, ['Le tour de la meute est passé.', 'Le Loup blanc a fait son choix.', 'La Sorcière a fait son choix.']);
  });

  it('les morts sont annoncés dans l’ordre des places, pas dans celui des pouvoirs', () => {
    const report = (bite: string, poison: string) => {
      const t = deal({ expected: 9, wolves: 2, roles: ['sorciere'] });
      night(t, { loups: { target: bite }, sorciere: { save: false, target: poison } });
      const { text, about } = t.game.state;
      return { text, about, history: history(t) };
    };
    assert.deepEqual(report('p8', 'p5').about, ['p5', 'p8']);
    assert.deepEqual(report('p8', 'p5'), report('p5', 'p8'));
  });

  it('une nuit où le Loup blanc peut tuer, le matin ne dit pas si la meute a attaqué ; les autres nuits, si', () => {
    const t = deal({ expected: 11, wolves: 2, roles: ['loup-blanc'] });
    const told = (choices: Record<string, object>) => { night(t, choices); return history(t).at(-1)!.details[0]; };
    assert.equal(told({}), 'La meute n’a attaqué personne.');
    sleep(t);
    assert.equal(told({ loups: { target: 'p9' } }), 'Le tour de la meute est passé.');
    sleep(t);
    assert.equal(told({ loups: { target: 'p8' } }), 'La meute a attaqué.');
    sleep(t);
    assert.equal(told({}), 'Le tour de la meute est passé.');
  });

  it('une nuit où le Loup blanc peut tuer, les mêmes morts donnent le même matin, quel que soit l’auteur', () => {
    const dawn = (camp: 'loups' | 'village', choices: (dog: string) => Record<string, object>) => {
      const t = deal({ expected: 12, wolves: 2, roles: ['chien-loup', 'loup-blanc', 'salvateur', 'sorciere'] });
      const dog = t.seats.find((p) => p.role === 'chien-loup')!;
      night(t, { 'chien-loup': { camp } });
      sleep(t);
      night(t, choices(dog.id));
      assert.deepEqual(t.seats.filter((p) => !p.alive), [dog]);
      return { text: t.game.state.text, details: history(t).at(-1)!.details };
    };
    const none = { save: false, target: null };
    const eaten = dawn('village', (dog) => ({ salvateur: { target: 'p11' }, loups: { target: dog }, 'loup-blanc': { target: null }, sorciere: none }));
    const white = (bite: object, witch: object) => dawn('loups', (dog) => ({ salvateur: { target: 'p11' }, loups: bite, 'loup-blanc': { target: dog }, sorciere: witch }));
    assert.deepEqual(white({ target: 'p10' }, { save: true, target: null }), eaten, 'potion de vie');
    assert.deepEqual(white({ target: 'p11' }, none), eaten, 'protection');
    assert.deepEqual(white({ target: null }, none), eaten, 'meute sans victime');
  });

  it('le matin ne dit ni si le Voleur a changé de carte, ni si le Loup blanc a tué ; la fin le dit', () => {
    const tale = (card: number | null, target: string | null) => {
      const t = deal({ expected: 11, wolves: 2, roles: ['voleur', 'chien-loup', 'loup-blanc'] });
      t.game.state.aside = ['villageois', 'villageois'];
      night(t, { voleur: { card }, 'chien-loup': { camp: 'loups' } });
      const first = history(t).at(-1)!.details;
      sleep(t);
      night(t, { 'loup-blanc': { target: target && t.seats.find((p) => p.role === target)!.id } });
      const morning = [first, history(t).at(-1)!.details];
      t.game.state.phase = 'ENDED';
      return { morning, end: history(t, 'ENDED').flatMap(({ details }) => details).join(' ') };
    };
    const [quiet, busy] = [tale(null, null), tale(0, 'chien-loup')];
    assert.deepEqual(busy.morning, quiet.morning);
    assert.match(quiet.end, /a gardé sa carte.*\(Loup blanc\) n’a tué personne/);
    assert.match(busy.end, /a pris la carte Villageois.*\(Loup blanc\) a tué Nom/);
  });

  it('les phrases restent vraies quand une protection ne suffit pas', () => {
    const potions = deal({ expected: 8, wolves: 2, roles: ['sorciere'] });
    night(potions, { loups: { target: 'p7' }, sorciere: { save: true, target: 'p7' } });
    assert.equal(potions.seats[7]!.alive, false);
    assert.deepEqual(history(potions).at(-1)!.details, ['La meute a attaqué.', 'La Sorcière a utilisé sa potion de vie.', 'La Sorcière a tué.']);
    const girl = deal({ expected: 8, wolves: 2, roles: ['salvateur', 'petite-fille'] });
    const { id, name } = girl.seats.find((p) => p.role === 'petite-fille')!;
    night(girl, { salvateur: { target: id }, loups: { target: id } });
    assert.equal(girl.game.playerOf(id)!.alive, false);
    assert.deepEqual(history(girl).at(-1)!.details, ['La meute a attaqué.', 'Le Salvateur a veillé sur quelqu’un.']);
    girl.game.state.phase = 'ENDED';
    assert.ok(history(girl, 'ENDED').at(-1)!.details.some((line) => line.endsWith(`(Salvateur) a veillé sur ${name}.`)));
  });

  it('un Voleur absent changé en loup, ou un Enfant sauvage devenu loup : le matin n’en dit rien', () => {
    const t = deal({ expected: 11, wolves: 2, roles: ['voleur', 'enfant-sauvage'] });
    const child = t.seats.find((p) => p.role === 'enfant-sauvage')!;
    t.game.state.aside = ['loup-garou', 'loup-garou'];
    night(t, { 'enfant-sauvage': { target: 'p6' } });
    t.game.casualties(['p6'], 'Verdict');
    sleep(t);
    night(t, {});
    const told = () => history(t, t.game.state.phase === 'ENDED' ? 'ENDED' : 'REPORT').filter(({ text, details }) => details.length && !text.includes('· vote')).map(({ details }) => details.join(' '));
    assert.deepEqual(told(), ['L’Enfant sauvage a choisi un modèle. La meute n’a attaqué personne.', 'La meute n’a attaqué personne.']);
    t.game.state.phase = 'ENDED';
    const [first, second] = told();
    assert.match(first!, /Nom3 \(Voleur\) a pris la carte Loup-garou\./);
    assert.ok(second!.includes(`${child.name} (Enfant sauvage) a rejoint la meute après la mort de Nom6.`));
  });

  it('un Enfant sauvage qui rejoint la meute juste avant la fin : l’histoire le dit, à l’aube comme au verdict', () => {
    for (const verdict of [false, true]) {
      const t = deal({ expected: 5, roles: ['enfant-sauvage'] }); // p0 loup, p1 Enfant sauvage
      night(t, { 'enfant-sauvage': { target: 'p2' }, loups: { target: verdict ? 'p3' : 'p2' } });
      if (verdict) t.game.casualties(['p2'], 'Verdict');
      const joined = 'Nom1 (Enfant sauvage) a rejoint la meute après la mort de Nom2.';
      assert.doesNotMatch(JSON.stringify(t.seats.map((p) => personal(t.game, 'ABCD', p))), /a rejoint la meute/);
      t.game.state.phase = 'ENDED';
      assert.ok(history(t, 'ENDED').at(-1)!.details.includes(joined), verdict ? 'au verdict' : 'à l’aube');
    }
    const t = deal({ expected: 5, roles: ['enfant-sauvage'] });
    night(t, { 'enfant-sauvage': { target: 'p2' }, loups: { target: 'p3' } });
    t.game.casualties(['p2', 'p1'], 'Verdict');
    t.game.state.phase = 'ENDED';
    assert.deepEqual(history(t, 'ENDED').at(-1)!.details, [], 'mort avec son modèle, il n’a rien rejoint');
  });

  it('au téléphone, une meute partagée deux fois ne s’est pas mise d’accord', () => {
    const t = deal({ expected: 7, wolves: 2, phones: true });
    const vote = () => {
      while (t.game.state.current?.step !== 'loups' || t.game.state.current.stage !== 'acting') t.tick();
      for (const [i, target] of [[0, 'p5'], [1, 'p6']] as const) t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'loups', target }, t.seats[i]);
    };
    vote();
    vote();
    t.until('REPORT');
    assert.deepEqual(history(t).at(-1)!.details, ['La meute ne s’est pas mise d’accord.']);
  });
});
