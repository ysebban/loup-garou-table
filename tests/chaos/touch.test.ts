import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { NightPanel, TabletTable } from '../../src/game/game.messages.ts';
import { type Gesture, Gestures } from '../../web/narration/chaos/gestures.ts';
import type { Seen } from '../../web/narration/chaos/moment.ts';
import { type SceneZones, zoneAt } from '../../web/narration/chaos/zones.ts';
import { categoryOf, shelf, spot, stageDirector, useClock, view, wait, written } from '../support/chaos.ts';

beforeEach(() => useClock());
afterEach(() => mock.timers.reset());

describe('Chaos : zones et gestes', () => {
  const folder = new URL('../../web/decor/zones/', import.meta.url);
  const scenes = readdirSync(folder).map((file) => [file, JSON.parse(readFileSync(new URL(file, folder), 'utf8')) as SceneZones] as const);

  it('chaque zone se retrouve sous le doigt, quel que soit le cadrage, et aucune scène de nuit n’en a', () => {
    assert.deepEqual(scenes.map(([file]) => file).sort(), ['aube.json', 'distribution.json', 'place.json', 'salon.json', 'tribunal.json']);
    for (const [file, scene] of scenes) {
      for (const frame of [{ left: 0, top: 0, width: 1536 }, { left: -60, top: -120, width: 1180 }]) {
        const scale = frame.width / scene.width;
        const found = new Set<string | null>();
        for (let x = 0; x < scene.width; x += 6) for (let y = 0; y < scene.height; y += 6) found.add(zoneAt(scene, frame, frame.left + x * scale, frame.top + y * scale));
        for (const { zone } of scene.zones) assert.ok(found.has(zone), `${file} ${zone}`);
      }
    }
  });

  it('une petite fenêtre se touche avec un doigt, sans gagner sur son voisinage lointain', () => {
    const scene: SceneZones = { width: 1000, height: 1000, zones: [{ zone: 'fenetres', points: [[500, 500], [510, 500], [510, 510], [500, 510]] }, { zone: 'ciel', points: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]] }] };
    const at = (x: number) => zoneAt(scene, { left: 0, top: 0, width: 1000 }, x, 505);
    assert.deepEqual([at(505), at(524), at(530), at(1200)], ['fenetres', 'fenetres', 'ciel', null]);
  });

  it('tape, appui, caresse, pincement et main posée ne se confondent pas', () => {
    const heard: string[] = [];
    const gestures = new Gestures((g) => heard.push(g.kind === 'hold' ? `hold ${g.seconds}` : g.kind));
    const told = () => heard.splice(0).join(', ');
    gestures.down(1, 10, 10, spot()); gestures.up(1);
    assert.equal(told(), 'tap');
    gestures.down(1, 10, 10, spot()); wait(6); gestures.up(1);
    assert.equal(told(), 'hold 2, hold 5, release');
    gestures.down(1, 10, 10, spot()); wait(1); gestures.move(1, 200, 10); gestures.move(1, 300, 10); gestures.up(1);
    assert.equal(told(), 'stroke');
    gestures.down(1, 10, 10, spot()); gestures.move(1, 200, 10); gestures.up(1);
    assert.equal(told(), '', 'un défilement rapide n’est rien');
    gestures.down(1, 10, 10, spot()); gestures.down(2, 60, 10, spot()); gestures.move(2, 200, 10); gestures.up(1); gestures.up(2);
    assert.equal(told(), 'pinch');
    for (let id = 1; id <= 5; id++) gestures.down(id, id * 40, 10, spot());
    for (let id = 1; id <= 5; id++) gestures.up(id);
    assert.equal(told(), 'hand');
    gestures.down(1, 10, 10, spot()); wait(3); gestures.reset(); wait(20); gestures.up(1);
    assert.equal(told(), 'hold 2');
  });
});

describe('Chaos : réactions', () => {
  /** Tablette au salon, sans intervention spontanée. */
  function lounge({ seed = 1, level = 'chaos' as 'modere' | 'chaos', store = shelf(), seen = view({ phase: 'LOBBY' }) as Seen, left = null as number | null } = {}) {
    const made = stageDirector({ seed, level, store });
    made.director.moment(seen);
    made.director.free(seen.turn, left);
    made.director.stop(); // garde la parole, sans le calendrier
    const said = () => made.stage.played.splice(0).map(({ id }) => id);
    const send = (gesture: Gesture) => { made.director.touch(gesture); return said().map(categoryOf); };
    const tap = (where = spot(), held = 80, x = 0) => send({ kind: 'tap', spot: where, held, x });
    return { ...made, said, send, tap };
  }

  it('chaque endroit a ses répliques, et insister sur la lune lance son histoire', () => {
    const { tap } = lounge();
    const slow = (where = spot()) => { const heard = tap(where); wait(8); return heard; };
    assert.deepEqual(slow(spot('lune')), ['lune-libre']);
    for (let i = 0; i < 4; i++) assert.deepEqual(slow(spot('lune')), ['lune']);
    assert.deepEqual(slow(spot('cloche')), ['cloche']);
    assert.deepEqual(slow(spot('maisons')), ['maisons']);
    assert.deepEqual(slow(spot('maisons')), ['tape-simple'], 'le même coin se repose');
    assert.deepEqual(slow(spot(null, 'qr')), ['qr']);
    assert.deepEqual(slow(spot('urne')), ['tape-simple'], 'l’urne ne parle qu’au tribunal');
  });

  it('sur la place et au tribunal, chaque élément du décor a ses propres répliques', () => {
    for (const [phase, file] of [['DEBATE', 'place'], ['REPORT', 'tribunal'], ['HUNTER', 'tribunal']] as const) {
      const { zones } = JSON.parse(readFileSync(new URL(`../../web/decor/zones/${file}.json`, import.meta.url), 'utf8')) as SceneZones;
      for (const zone of new Set(zones.map((z) => z.zone))) {
        const [heard] = lounge({ seen: view({ phase }) }).tap(spot(zone));
        assert.ok(heard === zone || heard === `${zone}-libre`, `${phase} ${zone} : ${heard}`);
      }
    }
  });

  it('jamais deux fois la même phrase de suite, même en insistant', () => {
    const { director, stage } = lounge();
    for (let i = 0; i < 60; i++) { director.touch({ kind: 'tap', spot: spot(), held: 80, x: 0 }); wait(9); }
    const ids = stage.played.map(({ id }) => id);
    const simple = ids.filter((id) => categoryOf(id) === 'tape-simple');
    assert.ok(simple.length > 20);
    assert.equal(new Set(simple.slice(0, 40)).size, Math.min(40, simple.length));
  });

  it('il s’agace, déroule deux progressions, boude, puis se réconcilie', () => {
    const { tap, said } = lounge();
    const heard: string[] = [];
    for (let i = 0; i < 400 && !heard.includes('bouderie'); i++) { heard.push(...tap()); wait(1.5); heard.push(...said().map(categoryOf)); }
    const rushes = [...new Set(heard.filter((c) => c.startsWith('rafale-')))];
    assert.equal(rushes.length, 2);
    for (const rush of rushes) assert.ok(heard.filter((c) => c === rush).length >= 5);
    assert.equal(heard.at(-1), 'bouderie');
    for (let i = 0; i < 8; i++) { assert.deepEqual(tap(), []); wait(2); }
    wait(6);
    const [nudge] = said();
    assert.ok(written(nudge!).conditions.includes('relance_bouderie'));
    wait(20);
    assert.deepEqual(said().map(categoryOf), ['reconciliation']);
    wait(8);
    assert.deepEqual(tap(), ['tape-simple']);
  });

  it('marteler le vexe, toucher pendant une plaisanterie la coupe net', () => {
    const { tap, director, stage } = lounge();
    const heard: string[] = [];
    for (let i = 0; i < 10; i++) { heard.push(...tap()); mock.timers.tick(150); }
    wait(5);
    for (let i = 0; i < 9; i++) { heard.push(...tap()); mock.timers.tick(150); }
    assert.ok(heard.includes('martelage') || heard.some((c) => c.startsWith('rafale-')), heard.join());
    wait(40);
    let cut = 0;
    let talked = 0;
    for (let turn = 2; turn < 40; turn++) {
      director.moment(view({ phase: 'DEBATE', turn, night: 1 }));
      director.free(turn, 100);
      wait(1);
      const joking = stage.busy;
      stage.played.length = 0;
      const reply = tap();
      if (!joking) continue;
      cut++;
      if (reply.length) { assert.deepEqual(reply, ['interruption']); talked++; } else assert.equal(stage.busy, false);
    }
    assert.ok(cut > 20 && talked > cut / 3 && talked < cut, `${talked} sur ${cut}`);
  });

  it('un doigt laissé en place a sa chute au relâchement, et l’histoire repart du début', () => {
    let falls = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { send, said, director } = lounge({ seed });
      for (let round = 0; round < 2; round++) {
        const ids: string[] = [];
        for (const seconds of [2, 5, 10]) { director.touch({ kind: 'hold', spot: spot(), seconds }); ids.push(...said()); wait(4.5); }
        assert.deepEqual(ids.map((id) => written(id).suite!.ordre), [1, 2, 3].slice(0, ids.length));
        falls += send({ kind: 'release' }).length;
        wait(6);
      }
    }
    assert.ok(falls >= 6, String(falls));
  });

  it('les secrets se trouvent une fois par soirée', () => {
    const store = shelf();
    const { tap, send, said } = lounge({ store });
    const pattern = (steps: [where: ReturnType<typeof spot>, pause: number, held?: number, x?: number][]) => {
      const heard: string[] = [];
      for (const [where, pause, held = 80, x = 0] of steps) { heard.push(...tap(where, held, x)); mock.timers.tick(pause); }
      wait(30);
      said();
      return heard;
    };
    const door = [500, 250, 250, 500, 0].map((pause) => [spot(), pause] as [ReturnType<typeof spot>, number]);
    assert.ok(pattern(door).includes('secret-toctoc'));
    assert.ok(!pattern(door).includes('secret-toctoc'));
    assert.deepEqual(pattern([[spot('lune'), 900], [spot(null, 'logo'), 900], [spot('lune'), 0]]).slice(-2), ['secret-lune-loup', 'secret-lune-loup']);
    assert.ok(pattern([10, 60, 120, 200].map((x) => [spot('fenetres'), 700, 80, x])).includes('secret-fenetres'));
    assert.ok(pattern([80, 80, 80, 600, 600, 600, 80, 80, 80].map((held) => [spot(), 900, held])).includes('secret-sos'));
    send({ kind: 'hold', spot: spot(), seconds: 13 });
    assert.deepEqual(send({ kind: 'hold', spot: spot('lune'), seconds: 13 }), ['secret-lune-13']);
    wait(30);
    pattern([[spot('maisons'), 900], [spot('ciel'), 900]]);
    const bells = Array.from({ length: 13 }, () => [spot('cloche'), 900] as [ReturnType<typeof spot>, number]);
    const rung = pattern(bells);
    assert.ok(rung.includes('tour-village') && rung.includes('secret-treize-cloches'), rung.join());
    assert.ok(!store.get('lg.chaos.memoire')!.includes('Ana'));
  });

  it('pendant le débat, il répond peu, et jamais au-delà de sa limite', () => {
    for (const [level, limit] of [['modere', 6], ['chaos', 12]] as const) {
      const { tap, director, stage } = lounge({ level, seen: view({ phase: 'DEBATE', turn: 1, night: 1 }), left: 178 });
      wait(6);
      let replies = 0;
      const start = Date.now();
      let last = -Infinity;
      while (Date.now() - start < 160_000) {
        const heard = stage.busy ? [] : tap(spot('ciel'));
        if (heard.length && heard[0] !== 'secret-cent') { // la centième tape passe hors compte
          assert.ok(Date.now() - last >= (level === 'modere' ? 8000 : 5000));
          last = Date.now();
          replies++;
        }
        wait(1);
      }
      assert.ok(replies > 2 && replies <= limit, `${level} ${replies}`);
      director.stop();
    }
  });

  it('au vote, la nuit, avec les amoureux ou pendant une annonce, aucun geste ne compte', () => {
    const silent: Seen[] = [
      view({ phase: 'VOTE', turn: 5, night: 1 }), view({ phase: 'BOND', turn: 5, night: 1 }), view({ phase: 'TIE', turn: 5, night: 1 }),
      view({ phase: 'NIGHT', turn: 5, title: 'La Voyante', night: 1, panel: { stage: 'waiting' } as NightPanel } as Partial<TabletTable> & { phase: 'NIGHT' }),
    ];
    for (const seen of silent) {
      const { director, stage, memory } = lounge({ seen, left: 25 });
      const before = JSON.stringify(memory.notes.evening);
      const plan = stage.played.length;
      for (let i = 0; i < 20; i++) director.touch({ kind: 'tap', spot: spot('lune'), held: 80, x: 0 });
      assert.equal(stage.played.length, plan);
      assert.equal(JSON.stringify(memory.notes.evening), before);
    }
    const { director, tap } = lounge({ seen: view({ phase: 'DEBATE', turn: 3, night: 1 }), left: 100 });
    director.yield(); // une réécoute commence
    assert.deepEqual(tap(), []);
  });

  it('un réglage changé, une réécoute de trop et un long départ se commentent au retour', () => {
    const { director, said, settings } = lounge();
    const after = (act: () => void) => { act(); wait(1); const heard = said().map(categoryOf); wait(9); said(); return heard; };
    assert.deepEqual(after(() => { director.remark({ from: ['intensite'], flags: ['vers:chaos'] }); director.resume(); }), ['intensite']);
    assert.deepEqual(after(() => { settings.voice = 'pierre'; director.remark({ from: ['voix-changee'] }); director.resume(); }), ['voix-changee']);
    settings.voice = 'estelle';
    assert.deepEqual(after(() => { director.stop(); director.back(60); }), []);
    assert.deepEqual(after(() => { director.stop(); director.back(200); }), ['retour-absence']);
    director.moment(view({ phase: 'DEBATE', turn: 2, night: 1 }));
    director.free(2, 100);
    wait(8);
    said();
    assert.deepEqual(after(() => { director.yield(); director.remark({ from: ['reecouter'] }); director.free(2, 80); }), ['reecouter']);
  });
});
