import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Rota, type Turns } from '../../web/narration/chaos/rota.ts';
import { seeded } from '../support/table.ts';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `r${i}`);
const any = () => true;
/** Joue `n` répliques d'affilée. */
const hear = (rota: Rota, n: number, playable: (id: string) => boolean = any) => Array.from({ length: n }, () => {
  const id = rota.next(playable)!;
  rota.played(id);
  return id;
});

describe('Tour de rôle', () => {
  it('chaque réplique passe avant qu’une seule revienne, et le dernier tiers ne revient pas aussitôt', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const n of [2, 3, 5, 12]) {
        const rota = new Rota(ids(n), undefined, seeded(seed));
        const rounds = Array.from({ length: 4 }, () => hear(rota, n));
        const third = Math.ceil(n / 3);
        for (const [i, round] of rounds.entries()) {
          assert.equal(new Set(round).size, n);
          if (i) assert.ok(!round.slice(0, third).some((id) => rounds[i - 1]!.slice(-third).includes(id)), `${n} : ${rounds[i - 1]} puis ${round}`);
        }
      }
    }
  });

  it('une réplique bloquée garde sa place et passe la première dès qu’elle le peut', () => {
    const rota = new Rota(ids(6), undefined, seeded(3));
    const blocked = rota.turns.waiting[0]!;
    const others = hear(rota, 12, (id) => id !== blocked);
    assert.ok(!others.includes(blocked));
    assert.equal(new Set(others.slice(0, 5)).size, 5);
    assert.equal(rota.next(any), blocked);
  });

  it('une réplique retenue puis rendue retrouve sa place', () => {
    const rota = new Rota(ids(4), undefined, seeded(3));
    const [first, second] = rota.turns.waiting;
    rota.hold(first!);
    assert.equal(rota.next(any), second);
    rota.release(first!);
    assert.equal(rota.next(any), first);
  });

  it('la file survit à un rechargement et à une nouvelle banque', () => {
    const rota = new Rota(ids(10), undefined, seeded(3));
    const before = hear(rota, 6);
    const saved = JSON.parse(JSON.stringify(rota.turns)) as Turns;
    const known = ids(10).filter((id) => id !== before[0] && id !== rota.turns.waiting[0]);
    const again = new Rota([...known, 'nouvelle'], saved, seeded(9));
    assert.deepEqual(again.turns.heard, before.slice(1));
    assert.deepEqual(new Set(again.turns.waiting), new Set([...rota.turns.waiting.slice(1), 'nouvelle']));
    assert.ok(!hear(again, 4).some((id) => before.includes(id)));
  });

  it('rien de jouable : silence, et les files ne bougent pas', () => {
    const rota = new Rota(ids(3), undefined, seeded(3));
    hear(rota, 2);
    const before = structuredClone(rota.turns);
    assert.equal(rota.next(() => false), undefined);
    assert.deepEqual(rota.turns, before);
    assert.equal(new Rota([], undefined, seeded(1)).next(any), undefined);
  });
});
