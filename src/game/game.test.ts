import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { GameSetup } from '../room/room.messages.ts';
import { joinRoom, leaveRoom, openRoom, takeTablet } from '../room/room.core.ts';
import { RoomRepository } from '../room/room.repository.ts';
import { type ErrorCode, GameError } from '../shared/errors.ts';
import type { NightChoice, NightStep } from './game.model.ts';
import { configure } from './game.setup.ts';
import { nightPanel } from './game.night.ts';
import { personal, tabletTable } from './game.views.ts';
import { PROTOCOL } from '../shared/protocol.ts';

const setup: GameSetup = {
  expected: 5, wolves: 1, roles: [], tie: 'runoff', human: false, electMayor: false, sleepwalking: false, phones: false,
};
const rejects = (run: () => unknown, code: ErrorCode) =>
  assert.throws(run, (error) => error instanceof GameError && error.code === code);

/** Table complète. Tirage fixe : les rôles suivent l'ordre des places (loups, spéciaux, villageois). */
function fixture(options: Partial<GameSetup> = {}) {
  let time = 100;
  const room = openRoom({ rooms: new RoomRepository(), now: () => time, random: () => 0.999, pace: 1 }, { ...setup, ...options });
  const { game, players } = room;
  takeTablet(room, 1000, room.tabletKey);
  const join = { t: 'join', v: PROTOCOL, code: room.code } as const;
  for (let i = 0; i < game.config.expected; i++) joinRoom(room, i, { ...join, name: `Nom${i}` });
  game.advance(game.state.turn, null);
  const seats = players.all();
  const id = (seat: number) => seats[seat]!.id;
  const advance = (ms: number) => { time += ms; return game.tick(); };
  const late = (ms: number) => { time += ms; };
  /** Passe à la suite : le délai expire la nuit, le bouton de la tablette le jour. */
  const tick = (times = 1) => {
    while (times--) {
      if (game.next && !game.paused) game.advance(game.state.turn, null);
      else advance(150_000);
    }
  };
  const act = (seat: number, kind: 'vote' | 'hunter', target: number, turn = game.state.turn) =>
    game.act(seats[seat]!, { t: 'act', turn, kind, target: id(target) });
  const input = (kind: 'spoken' | 'wake' | 'hide') => game.nightInput({ t: 'night_input', turn: game.state.turn, kind });
  /** Mène l'appel en cours jusqu'à la saisie. */
  const wake = () => {
    if (game.state.current?.stage === 'calling') input('spoken');
    if (game.state.current?.stage === 'waiting') input('wake');
  };
  const choose = (kind: Exclude<NightChoice, 'cupidon' | 'sorciere' | 'renard' | 'chien-loup' | 'voleur' | 'loup-blanc'>, target: number) => {
    wake();
    return game.nightInput({ t: 'night_input', turn: game.state.turn, kind, target: id(target) });
  };
  const cupid = (a: number, b: number) => {
    wake();
    return game.nightInput({ t: 'night_input', turn: game.state.turn, kind: 'cupidon', target: id(a), second: id(b) });
  };
  const witch = (save: boolean, poison: number | null) => {
    wake();
    return game.nightInput({
      t: 'night_input', turn: game.state.turn, kind: 'sorciere', save, target: poison === null ? null : id(poison),
    });
  };
  const ready = () => {
    for (const seat of seats) game.act(seat, { t: 'act', turn: game.state.turn, kind: 'ready' });
    tick();
  };
  const pass = (seat: number) => game.act(seats[seat]!, { t: 'act', turn: game.state.turn, kind: 'pass' });
  const votes = (...targets: number[]) => targets.forEach((target, seat) => act(seat, 'vote', target));
  const alive = (seat: number) => seats[seat]!.alive;
  const step = () => game.state.current!.step;
  /** Laisse passer la nuit jusqu'à cet appel. */
  const to = (name: NightStep) => { while (step() !== name || game.state.phase !== 'NIGHT') tick(); };
  return { room, game, seats, id, advance, late, tick, act, input, wake, choose, cupid, witch, ready, votes, pass, alive, step, to, join };
}

describe('Composition', () => {
  it('refuse trop de rôles ou une meute majoritaire', () => {
    rejects(() => configure({ ...setup, wolves: 3 }), 'TOO_MANY_WOLVES');
    rejects(() => configure({ ...setup, expected: 3, roles: ['cupidon', 'voyante', 'sorciere'] }), 'TOO_MANY_ROLES');
    assert.equal(configure(setup).villagers, 4);
  });
  it('range les rôles dans l’ordre d’appel', () => {
    assert.deepEqual(configure({ ...setup, roles: ['sorciere', 'cupidon'] }).specials, ['cupidon', 'sorciere']);
  });
});

describe('Nuit', () => {
  it('une seule confirmation pour la meute, jamais contre elle-même', () => {
    const t = fixture({ wolves: 2, expected: 7 });
    t.ready();
    rejects(() => t.choose('loups', 1), 'BAD_TARGET');
    t.choose('loups', 6);
    rejects(() => t.choose('loups', 4), 'FORBIDDEN');
    assert.deepEqual(nightPanel(t.game), { stage: 'covered' });
    t.tick(2);
    assert.equal(t.alive(6), false);
  });

  it('Cupidon au réveil, vision masquée, protection et potions', () => {
    const t = fixture({ expected: 9, roles: ['voyante', 'cupidon', 'salvateur', 'sorciere', 'petite-fille'] });
    const { game } = t;
    t.ready();
    rejects(() => t.cupid(6, 6), 'BAD_TARGET');
    t.cupid(6, 7);
    t.tick();
    assert.equal(t.step(), 'voyante');
    assert.equal(t.choose('voyante', 0), 'tablet', 'la vision ne part que vers la tablette');
    assert.deepEqual(nightPanel(game), { stage: 'vision', name: 'Nom0', role: 'loup-garou' });
    t.input('hide');
    assert.deepEqual(nightPanel(game), { stage: 'covered' });
    t.to('salvateur');
    t.choose('salvateur', 3);
    t.tick();
    t.choose('loups', 3);
    t.tick();
    rejects(() => t.witch(true, 8), 'BAD_POTION');
    const panel = nightPanel(game);
    assert.ok(panel.stage === 'acting' && panel.kind === 'sorciere' && !panel.life && panel.victim === null);
    t.witch(false, 6);
    t.tick(2);
    assert.deepEqual(t.seats.filter((p) => !p.alive).map((p) => p.name), ['Nom6', 'Nom7']);
    const partners = t.seats.map((p) => personal(game, 'CODE', p)).map((v) => ('partner' in v ? v.partner : null));
    assert.deepEqual(partners.filter(Boolean), ['Nom7', 'Nom6']);

    // Deuxième nuit : plus de Cupidon, pas deux fois la même protection, potions uniques.
    while (game.state.night < 2) t.tick();
    t.tick();
    assert.equal(t.step(), 'voyante');
    t.choose('voyante', 0);
    t.input('hide');
    t.tick();
    rejects(() => t.choose('salvateur', 3), 'BAD_TARGET');
    t.choose('salvateur', 4);
    t.tick();
    t.choose('loups', 2);
    t.tick();
    rejects(() => t.witch(false, 8), 'BAD_TARGET');
    t.witch(true, null);
    t.tick(2);
    assert.equal(t.alive(2), true);

    // Troisième nuit : les deux potions sont vides, la Sorcière n'est plus appelée.
    while (game.state.night < 3) t.tick();
    while (t.step() !== 'loups') t.tick();
    t.choose('loups', 8);
    t.tick();
    assert.deepEqual([t.step(), t.seats.find((p) => p.role === 'sorciere')!.alive], ['dawn', true]);
  });

  for (const saved of [false, true]) {
    it(`la Petite fille protégée est mordue quand même, ${saved ? 'la potion la sauve' : 'elle meurt sans potion'}`, () => {
      // Loup 0, Salvateur 1, Petite fille 2, Sorcière 3.
      const t = fixture({ expected: 6, roles: ['salvateur', 'petite-fille', 'sorciere'] });
      t.ready();
      t.choose('salvateur', 2);
      t.tick();
      t.choose('loups', 2);
      t.tick();
      t.input('spoken');
      t.input('wake');
      const panel = nightPanel(t.game);
      assert.ok(panel.stage === 'acting' && panel.kind === 'sorciere');
      assert.deepEqual([panel.victim, panel.life], ['Nom2', true]);
      t.witch(saved, null);
      t.tick(2);
      assert.equal(t.alive(2), saved);
      while (t.game.state.night < 2) t.tick();
      t.tick();
      rejects(() => t.choose('salvateur', 2), 'BAD_TARGET');
    });
  }

  it('un rôle mort ne figure plus dans les appels de la nuit suivante', () => {
    const t = fixture({ roles: ['voyante'], expected: 6 });
    t.ready();
    t.choose('voyante', 0);
    t.input('hide');
    t.tick();
    t.choose('loups', 1);
    t.tick(2);
    assert.equal(t.alive(1), false);
    while (t.game.state.night < 2) t.tick();
    t.tick();
    assert.ok(!t.game.state.text.includes('Voyante'));
    assert.equal(t.step(), 'loups');
  });

  it('réveil de 30 secondes, appel sauté, nuit sans pause', () => {
    const t = fixture();
    t.ready();
    t.input('spoken');
    leaveRoom(t.room, 1000);
    leaveRoom(t.room, 0);
    t.advance(29_999);
    assert.equal(t.game.state.current!.stage, 'waiting');
    takeTablet(t.room, 1001, t.room.tabletKey);
    t.advance(1);
    assert.equal(t.step(), 'dawn');
    t.advance(5000);
    assert.equal(t.game.players.alive().length, 5);
  });

  it('une saisie non confirmée expire sans effet, une vision se masque seule', () => {
    const t = fixture({ roles: ['voyante'] });
    t.ready();
    t.choose('voyante', 0);
    t.advance(6000);
    assert.deepEqual(nightPanel(t.game), { stage: 'covered' });
    t.tick();
    t.input('spoken');
    t.input('wake');
    t.advance(30_000);
    assert.equal(t.game.state.current!.stage, 'covered');
    t.tick(2);
    assert.equal(t.game.players.alive().length, 5);
  });
});

describe('Jour', () => {
  it('le Chasseur tire avant le calcul de victoire, une seule fois', () => {
    const t = fixture({ expected: 3, roles: ['chasseur'] });
    t.ready();
    t.choose('loups', 1);
    t.tick(3);
    assert.equal(t.game.state.phase, 'HUNTER');
    rejects(() => t.act(2, 'hunter', 0), 'FORBIDDEN');
    rejects(() => t.act(1, 'hunter', 1), 'BAD_TARGET');
    t.act(1, 'hunter', 0);
    rejects(() => t.act(1, 'hunter', 2), 'FORBIDDEN');
    t.tick();
    assert.equal(t.game.state.winner, 'village');
  });

  it('à parité sans aucun recours, la meute gagne sans jouer un dernier tour pour rien', () => {
    const t = fixture({ expected: 5, wolves: 2 });
    t.ready();
    t.choose('loups', 4);
    t.tick(3);
    assert.deepEqual([t.game.players.alive().length, t.game.state.winner], [4, 'loups'], 'deux contre deux');
    assert.match(t.game.state.text, /ne peut plus reprendre l’avantage/);
  });

  it('à parité, un couple mixte peut encore l’emporter sur la meute', () => {
    // Loups 0 et 1, Cupidon 2, Villageois 3 et 4. Couple 0 et 3.
    const t = fixture({ expected: 5, wolves: 2, roles: ['cupidon'] });
    t.ready();
    t.cupid(0, 3);
    t.to('loups');
    t.choose('loups', 4);
    t.tick(4);
    assert.deepEqual([t.game.state.phase, t.game.state.winner], ['VOTE', null], 'deux contre deux');
    t.votes(1, 0, 1, 1);
    t.tick(2);
    t.choose('loups', 2);
    t.tick(3);
    assert.equal(t.game.state.winner, 'amoureux');
  });

  it('à un contre un, la Sorcière peut encore éliminer le dernier loup', () => {
    const t = fixture({ expected: 3, roles: ['sorciere'] });
    t.ready();
    t.choose('loups', 2);
    t.tick();
    t.witch(false, null);
    t.tick(4);
    assert.equal(t.game.state.phase, 'VOTE');
    t.tick(3);
    t.choose('loups', 1);
    t.tick();
    t.witch(true, 0);
    t.tick(3);
    assert.equal(t.game.state.winner, 'village');
  });

  it('couple mixte seul survivant', () => {
    const couple = fixture({ expected: 3, roles: ['cupidon'] });
    couple.ready();
    couple.cupid(0, 1);
    couple.to('loups');
    couple.choose('loups', 2);
    couple.tick(3);
    assert.equal(couple.game.state.winner, 'amoureux');
  });

  for (const tie of ['none', 'runoff'] as const) {
    it(`égalité (${tie}), bulletin modifiable, votes interdits`, () => {
      const t = fixture({ tie });
      t.ready();
      t.choose('loups', 4);
      t.tick(4);
      assert.equal(t.game.state.phase, 'VOTE');
      rejects(() => t.act(0, 'vote', 0), 'BAD_TARGET');
      rejects(() => t.act(1, 'vote', 4), 'BAD_TARGET');
      rejects(() => t.act(4, 'vote', 1), 'FORBIDDEN');
      t.act(0, 'vote', 3);
      t.act(0, 'vote', 1);
      assert.equal(t.game.ballots.size, 1);
      const { turn } = t.game.state;
      t.votes(1, 0, 1, 0);
      rejects(() => t.act(0, 'vote', 1, turn), 'STALE');
      if (tie === 'runoff') {
        assert.equal(t.game.state.phase, 'TIE');
        t.tick();
        rejects(() => t.act(0, 'vote', 2), 'BAD_TARGET');
        t.votes(1, 0, 1, 0);
      }
      assert.equal(t.game.state.phase, 'REPORT');
      assert.equal(t.game.players.alive().length, 4);
      t.tick();
      assert.equal(t.game.state.night, 2);
    });
  }

  it('second tour décisif, puis résultat définitif', () => {
    const t = fixture();
    t.ready();
    t.choose('loups', 4);
    t.tick(4);
    t.votes(1, 0, 1, 0);
    t.tick();
    t.votes(1, 0, 0, 0);
    t.tick();
    assert.equal(t.game.state.winner, 'village');
    t.tick(5);
    assert.equal(t.game.state.phase, 'ENDED');
    rejects(() => t.act(1, 'vote', 2), 'FORBIDDEN');
  });

  it('scrutin sans aucun bulletin : personne ne meurt', () => {
    const t = fixture({ human: false, electMayor: false, sleepwalking: false, phones: false });
    t.ready();
    t.choose('loups', 4);
    t.tick(4);
    assert.equal(t.game.state.phase, 'VOTE');
    t.tick();
    assert.equal(t.game.state.phase, 'REPORT');
    assert.deepEqual([0, 1, 2, 3].map((i) => t.alive(i)), [true, true, true, true]);
    assert.ok(t.game.state.history.some(({ text }) => text.includes('Aucune voix')));
  });

  it('un scrutin attend le village, puis la tablette le clôt : abstentions et retour d’un absent', () => {
    const t = fixture({ human: false, electMayor: false, sleepwalking: false, phones: false });
    t.ready();
    t.choose('loups', 4);
    t.tick(4);
    leaveRoom(t.room, 2);
    leaveRoom(t.room, 3);
    t.act(0, 'vote', 1);
    t.advance(3_600_000);
    assert.equal(t.game.state.phase, 'VOTE');
    joinRoom(t.room, 12, { ...t.join, token: t.seats[2]!.token });
    t.act(2, 'vote', 1);
    t.tick();
    assert.equal(t.game.state.phase, 'REPORT');
    assert.equal(t.alive(1), false);
    assert.ok(t.game.state.history.some(({ text }) => text.includes('Abstentions 2')));
  });

  it('sans tablette, le jour est en pause : rien n’avance avant son retour', () => {
    const t = fixture();
    t.ready();
    t.choose('loups', 4);
    t.tick(2);
    assert.equal(t.game.state.phase, 'REPORT');
    leaveRoom(t.room, 1000);
    assert.equal(t.game.paused, true);
    rejects(() => t.game.advance(t.game.state.turn, null), 'PAUSED');
    t.advance(600_000);
    assert.equal(t.game.state.phase, 'REPORT');
    leaveRoom(t.room, 2);
    takeTablet(t.room, 1001, t.room.tabletKey);
    t.tick();
    assert.equal(t.game.state.phase, 'DEBATE');
  });

  it('un téléphone verrouillé ne bloque ni la distribution, ni le départ, et retrouve sa carte', () => {
    const rooms = new RoomRepository();
    const room = openRoom({ rooms, now: () => 100, random: () => 0.999, pace: 1 }, setup);
    const { game, players } = room;
    takeTablet(room, 1000, room.tabletKey);
    const join = { t: 'join', v: PROTOCOL, code: room.code } as const;
    joinRoom(room, 0, { ...join, name: 'Nom0' });
    leaveRoom(room, 0);
    for (let i = 1; i < 5; i++) joinRoom(room, i, { ...join, name: `Nom${i}` });
    assert.equal(game.next, 'deal');
    game.advance(game.state.turn, null);
    assert.deepEqual([game.state.phase, game.paused], ['CARDS', false]);
    const [locked, ...present] = players.all();
    rejects(() => game.advance(game.state.turn, null), 'FORBIDDEN');
    for (const player of present) game.act(player, { t: 'act', turn: game.state.turn, kind: 'ready' });
    assert.deepEqual([game.state.phase, game.next], ['CARDS', 'continue']);
    game.advance(game.state.turn, null);
    assert.equal(game.state.phase, 'NIGHT');
    joinRoom(room, 10, { ...join, token: locked!.token });
    assert.equal(locked!.role, 'loup-garou');
  });

  it('le dernier tir attend le Chasseur, sans bloquer la table s’il ne revient pas', () => {
    const t = fixture({ roles: ['chasseur'] });
    t.ready();
    t.choose('loups', 1);
    t.tick(3);
    assert.equal(t.game.state.phase, 'HUNTER');
    rejects(() => t.game.advance(t.game.state.turn, null), 'FORBIDDEN');
    leaveRoom(t.room, 1);
    assert.deepEqual([t.game.paused, t.game.next], [false, 'continue']);
    joinRoom(t.room, 11, { ...t.join, token: t.seats[1]!.token });
    assert.equal(t.game.next, null);
    leaveRoom(t.room, 11);
    t.game.advance(t.game.state.turn, null);
    assert.deepEqual([t.game.state.phase, t.game.state.hunter, t.alive(0)], ['REPORT', null, true]);
    t.tick();
    assert.equal(t.game.state.phase, 'DEBATE');
  });

  it('une commande arrivée après l’échéance est refusée, même avant le tic suivant', () => {
    const t = fixture({ human: false, electMayor: false, sleepwalking: false, phones: false });
    t.ready();
    t.input('spoken');
    t.late(30_000);
    rejects(() => t.input('wake'), 'STALE');
    t.tick(4);
    assert.equal(t.game.state.phase, 'VOTE');
    t.late(3_600_000);
    t.act(0, 'vote', 1);
  });

  describe('nuit au téléphone', () => {
    // Loups 0 et 1, Voyante 2, Villageois 3 à 6.
    const start = () => {
      const t = fixture({ expected: 7, wolves: 2, roles: ['voyante'], phones: true });
      t.ready();
      const play = (seat: number, kind: 'voyante' | 'loups', target: number) =>
        t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind, target: t.id(target) }, t.seats[seat]);
      const stage = (seat: number) => {
        const { table } = personal(t.game, 'CODE', t.seats[seat]!);
        return 'panel' in table ? table.panel.stage : null;
      };
      const hunt = () => { t.to('loups'); t.input('spoken'); };
      return { ...t, play, stage, hunt };
    };

    it('seul le téléphone appelé s’allume et répond, la tablette ne montre rien', () => {
      const t = start();
      assert.deepEqual([t.step(), t.stage(2)], ['voyante', null], 'noir pendant l’annonce');
      assert.deepEqual(t.game.state.clips, ['voyantePhone']);
      rejects(() => t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'spoken' }, t.seats[2]), 'FORBIDDEN');
      t.input('spoken');
      assert.deepEqual([0, 1, 2, 3].map(t.stage), [null, null, 'acting', null]);
      rejects(() => t.play(0, 'voyante', 3), 'FORBIDDEN');
      rejects(() => t.choose('voyante', 3), 'FORBIDDEN');
      assert.equal(t.play(2, 'voyante', 0), 'all');
      assert.deepEqual([t.stage(2), t.stage(0), nightPanel(t.game)], ['vision', null, { stage: 'rest' }]);
    });

    it('la meute vote en direct : chacun voit les autres et change d’avis, le dernier vote décide', () => {
      const t = start();
      t.hunt();
      const panel = (seat: number) => {
        const { table } = personal(t.game, 'CODE', t.seats[seat]!);
        assert.ok('panel' in table && table.panel.stage === 'acting' && table.panel.kind === 'loups');
        const { choice, pack, runoff } = table.panel;
        return { choice, pack, runoff };
      };
      rejects(() => t.play(0, 'loups', 1), 'BAD_TARGET');
      assert.deepEqual(panel(0), { choice: null, pack: [{ name: 'Nom1', choice: null }], runoff: false });
      t.play(0, 'loups', 4);
      assert.deepEqual(panel(0), { choice: t.id(4), pack: [{ name: 'Nom1', choice: null }], runoff: false });
      assert.deepEqual(panel(1), { choice: null, pack: [{ name: 'Nom0', choice: 'Nom4' }], runoff: false });
      assert.deepEqual([2, 3, 4].map(t.stage), [null, null, null], 'personne d’autre ne voit ces votes');
      assert.deepEqual(nightPanel(t.game), { stage: 'rest' });
      t.play(0, 'loups', 5);
      assert.deepEqual(panel(1).pack, [{ name: 'Nom0', choice: 'Nom5' }]);
      t.play(1, 'loups', 5);
      assert.equal(t.game.state.current!.stage, 'covered');
      rejects(() => t.play(0, 'loups', 4), 'FORBIDDEN');
      t.tick(2);
      assert.deepEqual([t.game.state.phase, t.alive(4), t.alive(5)], ['REPORT', true, false]);
    });

    it('égalité : un seul second tour entre les ex æquo, puis personne n’est mangé', () => {
      const t = start();
      t.hunt();
      const { turn } = t.game.state;
      t.play(0, 'loups', 4);
      t.play(1, 'loups', 5);
      assert.deepEqual([t.game.state.clips, t.game.state.turn, t.stage(0)], [['tie'], turn + 1, 'acting']);
      rejects(() => t.play(0, 'loups', 3), 'BAD_TARGET');
      t.play(0, 'loups', 4);
      t.play(1, 'loups', 5);
      assert.equal(t.game.state.current!.stage, 'covered');
      t.tick(2);
      assert.equal(t.game.players.alive().length, 7);
    });

    it('un loup absent ne bloque pas : les votes reçus comptent à la fin du délai', () => {
      const t = start();
      t.hunt();
      leaveRoom(t.room, 1);
      t.play(0, 'loups', 4);
      t.tick(3);
      assert.deepEqual([t.game.state.phase, t.alive(4)], ['REPORT', false]);
      const silent = start();
      silent.hunt();
      silent.tick(3);
      assert.deepEqual([silent.game.state.phase, silent.game.players.alive().length], ['REPORT', 7]);
    });
  });

  it('le jour, aucune étape n’a de délai et la tablette annonce la suivante', () => {
    const t = fixture({ electMayor: true, expected: 7 });
    t.ready();
    rejects(() => t.game.advance(t.game.state.turn, 'rest'), 'FORBIDDEN');
    t.choose('loups', 6);
    const seen: unknown[] = [];
    const look = () => {
      const { phase, turn } = t.game.state;
      t.advance(3_600_000);
      assert.deepEqual([t.game.state.turn, t.game.secondsLeft], [turn, null], phase);
      const view = tabletTable(t.game, 'ABCD');
      assert.ok(!('next' in personal(t.game, 'ABCD', t.seats[0]!).table));
      seen.push(`${phase} ${'next' in view && view.next}`);
    };
    while (t.game.state.phase === 'NIGHT') t.tick();
    const press = () => { look(); t.tick(); };
    press();
    look();
    t.act(0, 'vote', 1); t.act(1, 'vote', 0);
    press(); press();
    t.votes(1, 0, 1, 1, 1, 1);
    press();
    t.votes(5, 4, 5, 5, 5, 4);
    look();
    assert.deepEqual(seen, ['REPORT election', 'VOTE close', 'VOTE close', 'TIE runoff', 'DEBATE verdict', 'REPORT night']);
  });

  it('le bouton ne nomme ni le tir du Chasseur ni la fin avant leur annonce', () => {
    const t = fixture({ roles: ['chasseur'] });
    t.ready();
    t.choose('loups', 1);
    while (t.game.state.phase === 'NIGHT') t.tick();
    assert.equal(t.game.next, 'continue');
    t.tick();
    assert.deepEqual([t.game.state.phase, t.game.next], ['HUNTER', null]);
    t.act(1, 'hunter', 0);
    assert.equal(t.game.next, 'continue');
    t.tick();
    assert.deepEqual([t.game.state.phase, t.game.next], ['ENDED', null]);
  });

  it('chaque issue annonce sa propre réplique', () => {
    const t = fixture({ expected: 4, roles: ['petite-fille'] });
    t.ready();
    t.tick(2);
    while (t.game.state.phase !== 'REPORT') t.tick();
    assert.deepEqual(t.game.state.clips, ['day', 'safe']);
    t.tick(2);
    t.act(0, 'vote', 2);
    t.act(1, 'vote', 2);
    t.act(2, 'vote', 1);
    t.act(3, 'vote', 2);
    assert.deepEqual(t.game.state.clips, ['outOne']);
    t.tick(2);
    t.choose('loups', 1);
    t.tick(3);
    assert.deepEqual(t.game.state.clips, ['loupsWin']);
  });
});

describe('Amoureux', () => {
  /** Loup 0, Cupidon 1, villageois ensuite. La nuit est menée jusqu'au premier vote, sans victime. */
  const couple = (a: number, b: number, options: Partial<GameSetup> = {}) => {
    const t = fixture({ roles: ['cupidon'], ...options });
    t.ready();
    t.cupid(a, b);
    return t;
  };
  const targets = (t: ReturnType<typeof fixture>, seat: number) => {
    const action = t.game.actionFor(t.seats[seat]!);
    return action?.kind === 'vote' ? action.targets.map((id) => t.seats.findIndex((p) => p.id === id)) : null;
  };
  const partners = (t: ReturnType<typeof fixture>) => t.seats.map((p) => personal(t.game, 'CODE', p)).map((v) => ('partner' in v ? v.partner : 'noir'));

  it('reconnaissance : chacun lit sa seule carte, puis les téléphones redeviennent noirs et la nuit reprend', () => {
    const t = couple(2, 3, { roles: ['cupidon', 'voyante', 'salvateur'], expected: 6 });
    t.to('voyante');
    while (t.game.state.phase !== 'BOND') t.tick();
    assert.equal(t.game.secondsLeft, 35);
    assert.deepEqual(partners(t), [null, null, 'Nom3', 'Nom2', null, null]);
    assert.ok(!JSON.stringify(tabletTable(t.game, 'CODE')).includes('partner'));
    assert.ok(t.seats.every((p) => t.game.actionFor(p) === null), 'aucun acquittement nominatif');
    t.advance(35_000);
    assert.deepEqual(partners(t), Array(6).fill('noir'));
    assert.deepEqual([t.step(), t.game.state.clips], ['bond', ['asleep']]);
    t.advance(8000);
    assert.deepEqual([t.step(), t.game.state.current!.stage], ['salvateur', 'calling']);
    while (t.game.state.night < 2) t.tick();
    assert.ok(!t.game.state.current!.queue.includes('bond'), 'première nuit seulement');
  });

  it('même reconnaissance si Cupidon n’a rien choisi, aucune sans Cupidon', () => {
    const screens = [true, false].map((chosen) => {
      const t = fixture({ roles: ['cupidon'] });
      t.ready();
      if (chosen) t.cupid(2, 3);
      while (t.game.state.phase !== 'BOND') t.tick();
      return JSON.stringify(tabletTable(t.game, 'CODE'), (key, value) => (['id', 'turn'].includes(key) ? undefined : value));
    });
    assert.equal(screens[0], screens[1]);
    const alone = fixture();
    alone.ready();
    assert.deepEqual(alone.game.state.current!.queue, ['dawn']);
  });

  it('une tablette perdue suspend la reconnaissance, un téléphone absent ne la retarde pas', () => {
    const t = couple(2, 3);
    while (t.game.state.phase !== 'BOND') t.tick();
    leaveRoom(t.room, 2);
    t.advance(5000);
    assert.equal(t.game.paused, false);
    leaveRoom(t.room, 1000);
    t.advance(60_000);
    takeTablet(t.room, 1001, t.room.tabletKey);
    assert.deepEqual([t.game.state.phase, t.game.secondsLeft], ['BOND', 30]);
  });

  it('avec un MJ humain, la reconnaissance attend son signal', () => {
    const t = fixture({ roles: ['cupidon'], human: true });
    const { game } = t;
    t.ready();
    game.advance(game.state.turn, 'rest');
    game.advance(game.state.turn, 'calling');
    t.cupid(2, 3);
    game.advance(game.state.turn, 'covered');
    assert.equal(game.state.phase, 'BOND');
    t.tick(3);
    assert.equal(game.state.phase, 'BOND');
    game.advance(game.state.turn, null);
    assert.equal(game.state.phase, 'NIGHT');
    game.advance(game.state.turn, 'rest');
    assert.equal(t.step(), 'loups');
  });

  it('pas de vote contre son amour, au second tour compris ; passer répond sans désigner', () => {
    const t = couple(2, 3);
    while (t.game.state.phase !== 'VOTE') t.tick();
    assert.deepEqual([targets(t, 2), targets(t, 3), targets(t, 4)], [[0, 1, 4], [0, 1, 4], [0, 1, 2, 3]]);
    rejects(() => t.act(2, 'vote', 3), 'BAD_TARGET');
    t.act(3, 'vote', 4);
    t.pass(3);
    assert.deepEqual(t.game.actionFor(t.seats[3]!), { kind: 'vote', targets: [0, 1, 4].map(t.id), choice: null, passed: true });
    t.act(0, 'vote', 4);
    t.act(1, 'vote', 4);
    t.act(4, 'vote', 1);
    const shown = () => JSON.stringify([tabletTable(t.game, 'ABCD'), personal(t.game, 'ABCD', t.seats[1]!)]);
    assert.doesNotMatch(shown(), / → |s’abstient/, 'rien avant la clôture');
    const [ana, bob, , , eve] = t.seats.map(({ name }) => name);
    t.act(2, 'vote', 0);
    assert.ok(shown().includes(`"${bob} → ${eve}"`), 'le téléphone et la tablette disent qui a voté contre qui');
    assert.deepEqual(t.game.state.history.at(-2)!.details, [`${ana} → ${eve}`, `${bob} → ${eve}`, `${t.seats[2]!.name} → ${ana}`, `${eve} → ${bob}`, `${t.seats[3]!.name} s’abstient`]);
    assert.equal(t.game.state.phase, 'REPORT', 'toutes les réponses closent le scrutin, un passage compris');
    assert.match(t.game.state.history.at(-2)!.text, /Abstentions 1$/);
  });

  it('second tour entre amoureux : il ne leur reste qu’à passer', () => {
    const t = couple(2, 3);
    while (t.game.state.phase !== 'VOTE') t.tick();
    t.act(0, 'vote', 2);
    t.act(1, 'vote', 3);
    t.pass(2);
    t.pass(3);
    t.pass(4);
    t.tick();
    assert.equal(t.game.state.runoff, true);
    assert.deepEqual([targets(t, 2), targets(t, 3)], [[], []]);
    for (const seat of [0, 1, 2, 3, 4]) t.pass(seat);
    assert.equal(t.game.state.phase, 'REPORT');
    assert.equal(t.game.players.alive().length, 5);
  });

  it('l’élection du maire reste ouverte à son amour ; un maire amoureux peut passer son verdict', () => {
    const t = couple(2, 3, { electMayor: true });
    while (t.game.state.phase !== 'VOTE') t.tick();
    assert.ok(targets(t, 2)!.includes(3));
    t.votes(3, 3, 3, 2, 3);
    t.tick();
    t.act(0, 'vote', 2);
    t.act(1, 'vote', 4);
    t.act(4, 'vote', 2);
    t.act(2, 'vote', 4);
    t.pass(3);
    assert.equal(t.game.state.ballot, 'decision');
    assert.deepEqual(targets(t, 3), [4]);
    rejects(() => t.act(3, 'vote', 2), 'BAD_TARGET');
    t.pass(3);
    assert.equal(t.game.players.alive().length, 5);
  });

  it('un loup seul ne peut pas attaquer son amour ; à plusieurs, l’écran ne trahit pas le couple', () => {
    const list = (wolves: number) => {
      const t = couple(0, 4, { expected: 6, wolves });
      t.to('loups');
      t.wake();
      const panel = nightPanel(t.game);
      assert.ok(panel.stage === 'acting');
      return { t, allowed: panel.targets.includes(t.id(4)) };
    };
    const alone = list(1);
    assert.equal(alone.allowed, false);
    rejects(() => alone.t.choose('loups', 4), 'BAD_TARGET');
    assert.equal(list(2).allowed, true);
  });

  it('la Sorcière amoureuse peut sauver son amour, pas l’empoisonner', () => {
    // Loup 0, Cupidon 1, Sorcière 2.
    const t = couple(2, 3, { roles: ['cupidon', 'sorciere'] });
    t.to('loups');
    t.choose('loups', 3);
    t.to('sorciere');
    rejects(() => t.witch(false, 3), 'BAD_TARGET');
    t.witch(true, null);
    while (t.game.state.phase !== 'REPORT') t.tick();
    assert.equal(t.game.players.alive().length, 5);
  });
});

describe('Secrets', () => {
  const SECRETS = ['role', 'token', 'ballots', 'lovers', 'tabletKey', 'targets', 'choice', 'victim', 'guard', 'bite'];
  /** Toutes les clés d'un message, à toute profondeur. */
  const keys = (value: unknown): string[] =>
    value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => [k, ...keys(v)]) : [];

  it('la vue commune ne dépend d’aucun rôle caché', () => {
    // Deux parties identiques, sauf l'attribution des rôles des survivants.
    const views = [0, 1].map((swap) => {
      const t = fixture({ expected: 7, wolves: 2, roles: ['voyante', 'chasseur'] });
      if (swap) [t.seats[0]!.role, t.seats[5]!.role] = [t.seats[5]!.role, t.seats[0]!.role];
      t.ready();
      t.tick(3);
      t.choose('loups', 6);
      const seen: unknown[] = [];
      while (t.game.state.phase !== 'VOTE') {
        t.tick();
        if (t.game.state.phase !== 'NIGHT') seen.push(tabletTable(t.game, 'CODE'));
      }
      t.act(1, 'vote', 2);
      seen.push(tabletTable(t.game, 'CODE'));
      return JSON.stringify(seen, (key, value) => (key === 'id' ? undefined : value));
    });
    assert.equal(views[0], views[1]);
  });

  it('la nuit, tous les téléphones reçoivent exactement le même message', () => {
    const t = fixture({ expected: 7, wolves: 2, roles: ['voyante', 'cupidon'] });
    t.ready();
    for (let i = 0; i < 20 && t.game.state.phase !== 'REPORT'; i++) {
      if (t.game.state.phase === 'BOND') t.tick();
      const screens = new Set(t.seats.map((p) => JSON.stringify(personal(t.game, 'CODE', p))));
      assert.equal(screens.size, 1);
      t.tick();
    }
  });

  it('suivi de la nuit : en attente, appelé, a répondu ou pas de réponse, jamais un nom', () => {
    const t = fixture({ roles: ['voyante', 'sorciere'] });
    t.ready();
    const calls = () => {
      const { table } = personal(t.game, 'CODE', t.seats[4]!);
      assert.ok('calls' in table);
      return table.calls.map(({ kind, status }) => `${kind} ${status}`);
    };
    assert.deepEqual(calls(), ['voyante called', 'loups waiting', 'sorciere waiting']);
    t.wake();
    assert.equal(calls()[0], 'voyante called', 'se lever ne dit rien aux téléphones');
    assert.equal(t.tick(), undefined);
    assert.deepEqual([t.step(), calls()[0]], ['voyante', 'voyante silent'], 'délai écoulé');
    t.to('loups');
    t.choose('loups', 4);
    assert.deepEqual(calls(), ['voyante silent', 'loups answered', 'sorciere waiting']);
    t.to('sorciere');
    t.witch(false, null);
    assert.deepEqual(calls(), ['voyante silent', 'loups answered', 'sorciere answered'], 'passer est une réponse');
    while (t.game.state.night < 2) t.tick();
    assert.ok(calls().every((call) => !/answered|silent/.test(call)), 'une nouvelle nuit repart de zéro');
  });

  it('le suivi annonce la meute même si les loups sont encore parmi les cartes du Voleur', () => {
    const t = fixture({ roles: ['voleur'] });
    t.ready();
    const wolf = t.seats.find((p) => p.role === 'loup-garou')!;
    wolf.role = 'villageois';
    t.game.state.aside = ['loup-garou', 'villageois'];
    t.to('voleur');
    const calls = () => {
      const { table } = personal(t.game, 'CODE', t.seats[4]!);
      assert.ok('calls' in table);
      return table.calls.map(({ kind }) => kind);
    };
    assert.deepEqual(calls(), ['voleur', 'loups']);
    t.wake();
    t.game.nightInput({ t: 'night_input', turn: t.game.state.turn, kind: 'voleur', card: 0 });
    assert.deepEqual([t.game.state.current!.stage, calls()], ['covered', ['voleur', 'loups']], 'son choix ne change rien au suivi');
  });

  it('prêt à voter : chacun le dit et peut changer d’avis, la tablette ouvre quand même le vote', () => {
    const t = fixture();
    t.ready();
    while (t.game.state.phase !== 'DEBATE') t.tick();
    const say = (seat: number, kind: 'ready' | 'wait') => t.game.act(t.seats[seat]!, { t: 'act', turn: t.game.state.turn, kind });
    const ready = () => { const table = tabletTable(t.game, 'CODE'); return 'ready' in table ? table.ready : null; };
    say(0, 'ready');
    say(0, 'ready');
    say(1, 'ready');
    assert.equal(ready(), 2, 'un double appui ne compte qu’une fois');
    assert.deepEqual(t.game.actionFor(t.seats[1]!), { kind: 'debate', ready: true });
    say(1, 'wait');
    assert.equal(ready(), 1);
    assert.equal(t.game.state.phase, 'DEBATE');
    t.tick();
    assert.equal(t.game.state.phase, 'VOTE');
    rejects(() => say(0, 'ready'), 'FORBIDDEN');
  });

  it('de jour, un téléphone ne connaît que son rôle, son choix et son partenaire', () => {
    const t = fixture({ expected: 7, wolves: 2, roles: ['voyante'] });
    t.ready();
    t.tick(3);
    t.choose('loups', 6);
    while (t.game.state.phase !== 'VOTE') t.tick();
    t.act(0, 'vote', 3);
    for (const [seat, player] of t.seats.entries()) {
      const view = personal(t.game, 'CODE', player);
      assert.ok('role' in view);
      assert.equal(view.role, player.role);
      assert.deepEqual(keys(view.table).filter((k) => SECRETS.includes(k)), ['role'], 'une seule carte, celle du mort');
      if (seat && view.action?.kind === 'vote') assert.equal(view.action.choice, null, 'bulletin d’un autre');
    }
    assert.deepEqual(keys(tabletTable(t.game, 'CODE')).filter((k) => SECRETS.includes(k)), ['role'],
      'une seule carte, celle du mort révélé');
  });

  it('la carte d’un mort est montrée à tous après son décès, jamais avant', () => {
    const t = fixture();
    t.ready();
    t.choose('loups', 4);
    assert.ok(!JSON.stringify(tabletTable(t.game, 'CODE')).includes('"role":'));
    t.tick(2);
    const dead = [{ id: t.id(4), role: 'villageois' }];
    const { table } = personal(t.game, 'CODE', t.seats[0]!);
    const view = tabletTable(t.game, 'CODE');
    assert.ok('revealed' in view && 'revealed' in table);
    assert.deepEqual([view.revealed, table.revealed], [dead, dead]);
  });
});

describe('Mairie et meneur', () => {
  it('élit sans tuer, puis réserve le départage au maire et aux ex æquo', () => {
    const t = fixture({ electMayor: true });
    t.ready();
    t.tick(4);
    assert.deepEqual([t.game.state.ballot, t.game.state.clips], ['election', ['election']]);
    t.votes(1, 2, 1, 1, 1);
    assert.equal(t.game.state.mayor, t.id(1));
    assert.equal(t.game.players.alive().length, 5);
    assert.deepEqual([t.game.state.phase, t.game.state.clips], ['DEBATE', ['mayor', 'debate']]);
    t.tick();
    t.votes(2, 3, 3, 2, 0);
    assert.deepEqual([t.game.state.ballot, t.game.state.clips], ['decision', ['decision']]);
    rejects(() => t.act(0, 'vote', 2), 'FORBIDDEN');
    rejects(() => t.act(1, 'vote', 4), 'BAD_TARGET');
    t.act(1, 'vote', 2);
    assert.equal(t.alive(2), false);
    t.tick(2);
    t.choose('loups', 1);
    t.tick(3);
    assert.equal(t.game.state.mayor, null);
    assert.equal(t.game.state.ballot, 'election');
  });

  it('exclut le maire de ses propres cibles et respecte son abstention', () => {
    const t = fixture({ electMayor: true });
    t.ready();
    t.tick(4);
    t.votes(1, 2, 1, 1, 1);
    t.tick();
    t.votes(1, 2, 1, 2, 0);
    rejects(() => t.act(1, 'vote', 1), 'BAD_TARGET');
    assert.deepEqual(t.game.actionFor(t.seats[1]!), { kind: 'vote', targets: [t.id(2)], choice: null, passed: false });
    t.tick();
    assert.equal(t.game.players.alive().length, 5);
    assert.equal(t.game.state.phase, 'REPORT');
  });

  it('masque la vision en six secondes même en mode humain', () => {
    const t = fixture({ human: true, roles: ['voyante'] });
    t.ready();
    const g = t.game;
    g.advance(g.state.turn, 'rest');
    g.advance(g.state.turn, 'calling');
    t.choose('voyante', 0);
    assert.equal(g.secondsLeft, 6);
    t.advance(6000);
    assert.equal(g.state.current?.stage, 'covered');
    assert.equal(g.state.current?.vision, null);
    assert.equal(g.secondsLeft, null);
  });

  it('limite l’élection à deux tours puis applique la règle sans maire', () => {
    const t = fixture({ electMayor: true, tie: 'none' });
    t.ready();
    t.tick(4);
    for (let i = 0; i < 2; i++) {
      t.act(0, 'vote', 1);
      t.act(1, 'vote', 0);
      t.tick(2);
    }
    assert.equal(t.game.state.mayor, null);
    assert.equal(t.game.state.ballot, 'verdict');
    t.votes(2, 3, 3, 2, 0);
    assert.equal(t.game.state.phase, 'REPORT');
    assert.equal(t.game.players.alive().length, 5);
  });

  it('attend le MJ et refuse une validation périmée ou en mode automatique', () => {
    const t = fixture({ human: true });
    t.ready();
    assert.equal(t.step(), 'sleep');
    const g = t.game;
    g.advance(g.state.turn, 'rest');
    t.tick(3);
    assert.equal(t.step(), 'loups');
    g.advance(g.state.turn, 'calling');
    rejects(() => g.advance(g.state.turn, 'calling'), 'STALE');
    t.choose('loups', 3);
    g.advance(g.state.turn, 'covered');
    g.advance(g.state.turn, 'rest');
    assert.equal(t.alive(3), false);
    rejects(() => fixture().game.advance(1, null), 'FORBIDDEN');
  });
});
