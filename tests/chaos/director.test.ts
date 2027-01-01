import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { NightPanel, TabletTable } from '../../src/game/game.messages.ts';
import { WRITTEN, categoryOf, idOf, shelf, smallBank, stageDirector, useClock, view, wait } from '../support/chaos.ts';

beforeEach(() => useClock());
afterEach(() => mock.timers.reset());
type Stage = NightPanel['stage'];
const call = (turn: number, title: string, stage: Stage = 'calling', night = 1) =>
  view({ phase: 'NIGHT', turn, title, night, panel: { stage } as NightPanel } as Partial<TabletTable> & { phase: 'NIGHT' });

it('une arrivée au salon laisse la priorité au test de voix', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const { director, stage } = stageDirector({ seed });
    const salon = view({ phase: 'LOBBY' });
    director.moment(salon);
    director.yield();
    const before = stage.played.length;
    director.moment(view({ phase: 'LOBBY', players: [...salon.players, salon.players[0]!] }));
    assert.equal(stage.played.length, before);
  }
});

describe('Chaos : la nuit', () => {
  /** Une nuit complète. `touches` : vues reçues pendant chaque appel parce que quelqu'un agit. */
  function night(seed: number, touches: number, level: 'modere' | 'chaos' = 'chaos', store = shelf()) {
    const { director, stage } = stageDirector({ seed, level, store });
    const start = Date.now();
    director.moment(call(1, 'Le village s’endort', 'rest'));
    director.free(1, 4);
    wait(5);
    for (const [i, title] of ['La Voyante', 'La meute', 'La Sorcière'].entries()) {
      const turn = i + 2;
      director.moment(call(turn, title));
      wait(4);
      director.free(turn, 11);
      for (let k = 0; k < 60; k++) {
        for (let n = 0; n < touches; n++) director.moment(call(turn, title, (['waiting', 'acting', 'vision', 'covered'] as const)[(k + n) % 4]));
        wait(1);
      }
    }
    director.moment(call(5, 'Avant l’aube', 'rest'));
    director.free(5, 5);
    wait(5);
    const relative = (list: typeof stage.played) => list.map(({ at, id }) => `${at - start} ${id}`);
    return { played: relative(stage.played), loaded: relative(stage.loaded), stops: stage.stops, heard: stage.played };
  }

  it('avec zéro ou cent contacts, mêmes répliques, mêmes instants, mêmes chargements', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const still = night(seed, 0);
      const busy = night(seed, 2);
      assert.ok(still.played.length >= 9, `${still.played.length} répliques`);
      assert.deepEqual([busy.played, busy.loaded, busy.stops], [still.played, still.loaded, still.stops]);
    }
  });

  it('un aparté parle de l’appel précédent, jamais d’un autre, et le Loup blanc n’entend pas renvoyer la meute au lit', () => {
    const asides = new Set<string>();
    const store = shelf();
    for (let seed = 1; seed <= 40; seed++) {
      for (const { id } of night(seed, 0, 'chaos', store).heard) if (categoryOf(id).startsWith('aparte-')) asides.add(categoryOf(id));
    }
    assert.deepEqual([...asides].sort(), ['aparte-loups', 'aparte-sorciere', 'aparte-voyante']);
    for (let seed = 1; seed <= 40; seed++) {
      const { director, stage } = stageDirector({ seed });
      director.moment(call(1, 'La meute', 'calling', 2));
      director.moment(call(2, 'Le Loup blanc', 'calling', 2));
      director.free(2, 10);
      wait(30);
      assert.ok(stage.played.length && !stage.played.some(({ id }) => categoryOf(id) === 'aparte-loups'));
    }
  });

  it('aucune réplique ne chevauche la fin d’un appel sans réponse, et le mode modéré laisse plus de silence', () => {
    const seconds = new Map(WRITTEN.repliques.map(({ id, duree_estimee_s: d }) => [id, d.estelle]));
    for (let seed = 1; seed <= 40; seed++) {
      const { director, stage } = stageDirector({ seed });
      director.moment(call(1, 'La Voyante'));
      const start = Date.now();
      director.free(1, 10);
      wait(70);
      for (const { at, id } of stage.played) {
        const from = (at - start) / 1000;
        assert.ok(from >= 30 || from + seconds.get(idOf(id))! <= 29.7, `${from} ${id}`);
      }
    }
    assert.ok(night(1, 0, 'modere').played.length < night(1, 0).played.length);
  });

  it('pendant que les amoureux se reconnaissent, silence', () => {
    const { director, stage } = stageDirector();
    for (const [turn, seen] of [view({ phase: 'BOND', turn: 1, title: 'Chacun regarde sa carte', night: 1 }), call(2, 'Le village se rendort', 'rest')].entries()) {
      director.moment(seen);
      director.free(turn + 1, 30);
      wait(30);
    }
    assert.deepEqual(stage.played, []);
  });
});

describe('Chaos : le jour', () => {
  const dawn = (turn: number, dead: number, extra: Partial<TabletTable> = {}) => {
    const { players } = view({ phase: 'LOBBY' });
    return view({ phase: 'REPORT', title: 'Aube', turn, night: 1, players: players.map((p, i) => ({ ...p, alive: i >= dead })), ...extra } as Partial<TabletTable> & { phase: 'REPORT' });
  };
  const said = (seen: Parameters<ReturnType<typeof stageDirector>['director']['moment']>[0][], left: number | null, count = 60) => {
    const categories = new Set<string>();
    for (let seed = 1; seed <= count; seed++) {
      const { director, stage } = stageDirector({ seed });
      for (const one of seen.slice(0, -1)) director.moment(one);
      const last = seen.at(-1)!;
      director.moment(last);
      director.free(last.turn, left);
      wait(3);
      for (const { id } of stage.played) categories.add(categoryOf(id));
    }
    return [...categories].sort();
  };
  const before = call(1, 'Avant l’aube', 'rest');

  it('sans chrono, le débat et le vote qui durent se remarquent une seule fois, même après une réécoute', () => {
    const later = (phase: 'DEBATE' | 'VOTE', from: number, to: number) => {
      const heard: string[] = [];
      for (let seed = 1; seed <= 60; seed++) {
        const { director, stage } = stageDirector({ seed, level: 'chaos' });
        director.moment(view({ phase, turn: 3, night: 1 }));
        director.free(3, null);
        wait(from);
        const seen = stage.played.length;
        wait(to - from);
        director.free(3, null); // réécoute : l'annonce vient de finir une deuxième fois
        wait(to);
        heard.push(...stage.played.slice(seen).map(({ id }) => categoryOf(id)));
        const { length } = stage.played.filter(({ id }) => ['debat-long', 'vote-traine'].includes(categoryOf(id)));
        assert.ok(length <= 1, `${phase} ${seed}`);
      }
      return [...new Set(heard)].sort();
    };
    assert.deepEqual(later('DEBATE', 30, 120), ['debat-fin', 'debat-long']);
    assert.deepEqual(later('VOTE', 25, 70), ['vote-traine']);
  });

  it('l’aube compte ses morts, et une aube chargée laisse la parole au débat', () => {
    assert.deepEqual(said([before, dawn(2, 0)], 6), ['aube-sans-mort', 'reveil']);
    assert.deepEqual(said([before, dawn(2, 1)], 6), ['aube-un-mort', 'reveil']);
    assert.deepEqual(said([before, dawn(2, 2)], 6), ['aube-plusieurs-morts', 'reveil']);
    const dream = dawn(2, 0, { history: [{ text: 'Aube 1 · La Voyante a parlé dans son sommeil. Elle a vu Cupidon.', details: ['La Voyante a regardé une carte.'] }] });
    assert.deepEqual(said([before, dream], 9), []);
    const debate = { phase: 'DEBATE' as const, turn: 3, night: 1, title: 'Le débat du village' };
    assert.deepEqual(said([before, dream, view(debate)], 100), ['songe']);
    // L'élection sépare l'aube du débat : le maire passe avant tout le reste.
    const vote = view({ phase: 'VOTE', turn: 3, night: 1, ballot: 'election', title: 'Élection du maire' });
    assert.deepEqual(said([before, dawn(2, 1), vote, view({ ...debate, turn: 4, mayor: '3' })], 100), ['mairie-elue']);
    assert.deepEqual(said([before, dawn(2, 1), vote, view({ ...debate, turn: 4 })], 100), ['mairie-vacante']);
  });

  it('fins : chacune ses répliques, et silence quand la cause est ambiguë', () => {
    const end = (winner: string, alive: number, night: number) => view({
      phase: 'ENDED', turn: 9, night, winner, players: dawn(1, 5 - alive).players,
    } as Partial<TabletTable> & { phase: 'ENDED' });
    assert.deepEqual(said([end('village', 3, 3)], null), ['fin-village']);
    assert.deepEqual(said([end('ange', 4, 0)], null), ['fin-ange']);
    assert.deepEqual(said([end('loup-blanc', 1, 4)], null), ['fin-loup-blanc']);
    assert.deepEqual(said([end('amoureux', 2, 3)], null), ['fin-amoureux']);
    assert.deepEqual(said([end('amoureux', 3, 1)], null), ['fin-amoureux-ange']);
    assert.deepEqual(said([end('amoureux', 2, 1)], null), []);
  });

  it('rien ne dépasse le temps restant ni ne se répète après une réécoute', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { director, stage } = stageDirector({ seed });
      director.moment(before);
      director.moment(dawn(2, 1));
      director.free(2, 1.5);
      wait(2);
      assert.deepEqual(stage.played, []);
      director.moment(view({ phase: 'DEBATE', turn: 3, night: 1 }));
      director.free(3, 115);
      wait(6);
      const first = stage.played.length;
      director.stop();
      director.free(3, 100);
      wait(20);
      assert.equal(stage.played.length, first);
    }
  });

  it('se tait dès qu’on le coupe, et ne reprend qu’à l’étape suivante', () => {
    const { director, stage, settings } = stageDirector();
    const hush = (cut: () => void) => {
      director.moment(call(hushed++, 'La meute'));
      director.free(hushed - 1, 10);
      wait(8);
      assert.ok(stage.played.length);
      cut();
      stage.played.length = 0;
      assert.equal(stage.busy, false);
      wait(60);
      assert.deepEqual(stage.played, []);
    };
    let hushed = 1;
    hush(() => director.stop());
    hush(() => director.moment(view({ phase: 'DEBATE', turn: hushed, night: 1, paused: true })));
    settings.voice = null;
    director.moment(call(50, 'La meute'));
    director.free(50, 10);
    wait(60);
    Object.assign(settings, { voice: 'estelle', level: 'desactive' });
    director.moment(call(51, 'La meute'));
    director.free(51, 10);
    director.free(12, 10); // annonce d'une étape passée
    wait(60);
    assert.deepEqual(stage.played, []);
  });
});

describe('Chaos : ordre et mémoire', () => {
  const lobby = (code: string) => view({ phase: 'LOBBY', code });

  it('une histoire avance d’un épisode par partie, dans l’ordre, même après un rechargement', () => {
    const episodes = ['origine', 'brouette'].flatMap((category) => [1, 2, 3].map((order) => (
      { id: `${category}-${order}`, category, suite: { id: category, order } })));
    const bank = () => smallBank(episodes, ['origine', 'brouette'].map((id) => ({ id, file: 'feuilleton', draw: 'suite' as const })));
    const store = shelf();
    const told: string[] = [];
    for (let game = 0; game < 8; game++) {
      const { director, stage } = stageDirector({ bank: bank(), store, seed: 5 + game });
      director.moment(lobby(`T${game}`));
      wait(400);
      assert.equal(stage.played.length, 1);
      told.push(stage.played[0]!.id);
    }
    const [first] = told[0]!.split('-');
    const second = first === 'origine' ? 'brouette' : 'origine';
    assert.deepEqual(told.slice(0, 6), [1, 2, 3].map((n) => `${first}-${n}`).concat([1, 2, 3].map((n) => `${second}-${n}`)));
    assert.deepEqual(told.slice(6), [`${first}-1`, `${first}-2`]);
  });

  it('une rare devient due après assez de communes', () => {
    const lines = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, category: 'nuit-village', contexts: ['NIGHT:creneau'], ...(i < 3 && { rarity: 'rare' as const }) }));
    const { director, stage } = stageDirector({ bank: smallBank(lines, [{ id: 'nuit-village', file: 'nuit', draw: 'file' }]) });
    for (let turn = 1; stage.played.length < 21; turn++) {
      director.moment(call(turn, 'La meute'));
      director.free(turn, 10);
      wait(30);
    }
    const rare = stage.played.flatMap(({ id }, i) => (Number(id.slice(1)) < 3 ? [i] : []));
    assert.ok(rare[0]! >= 6 && rare[1]! - rare[0]! >= 7, rare.join());
  });

  it('une scène à deux voix se joue en entier, ou pas du tout', () => {
    const scene = (voices: boolean) => smallBank((['pierre', 'estelle'] as const).map((voice, i) => ({
      id: `s${i}`, category: 'duo-chaise', voice, suite: { id: 'duo-chaise', order: i + 1 }, conditions: ['deux_voix', 'aucun_joueur:Pierre'],
      takes: voice === 'pierre' && !voices ? {} : { [voice]: { url: `${voice}/s${i}`, seconds: 2 } },
    })), [{ id: 'duo-chaise', file: 'duo', draw: 'scene' }]);
    const heard = (bank: ReturnType<typeof scene>, name: string) => {
      const all = new Set<string>();
      for (let seed = 1; seed <= 60; seed++) {
        const { director, stage } = stageDirector({ bank, seed });
        const { players } = view({ phase: 'LOBBY' });
        director.moment(view({ phase: 'LOBBY', players: [{ ...players[0]!, name }] }));
        wait(400);
        all.add(stage.played.map(({ id }) => id).join());
      }
      return [...all].sort();
    };
    assert.deepEqual(heard(scene(true), 'Ana'), ['', 'pierre/s0,estelle/s1']);
    assert.deepEqual(heard(scene(false), 'Ana'), ['']);
    assert.deepEqual(heard(scene(true), ' PIÈRRE '), ['']);
  });
});
