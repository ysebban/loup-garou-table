import { check } from '../shared/errors.ts';
import type { Room } from './room.model.ts';

/** Tables ouvertes. En mémoire : un redémarrage ou un déploiement les efface toutes. */
export class RoomRepository {
  readonly #byCode = new Map<string, Room>();

  #pausedUntil = 0;

  // Aucun await entre la vérification et le verrou. Expire si Argo abandonne.
  prepareRollout(): boolean {
    if (this.size !== 0) return false;
    this.#pausedUntil = performance.now() + 180_000;
    return true;
  }

  add(room: Room): void {
    check(performance.now() >= this.#pausedUntil, 'FULL', 'Mise à jour en cours. Réessayez dans quelques instants.');
    this.#byCode.set(room.code, room);
  }
  find(code: string): Room | undefined { return this.#byCode.get(code.toUpperCase()); }
  has(code: string): boolean { return this.#byCode.has(code); }
  remove(room: Room): void { this.#byCode.delete(room.code); }
  all(): Room[] { return [...this.#byCode.values()]; }
  get size(): number { return this.#byCode.size; }
}
