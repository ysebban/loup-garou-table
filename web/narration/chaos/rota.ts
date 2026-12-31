/** File enregistrée : `waiting` dans l'ordre de passage, `heard` de la plus ancienne à la plus récente. */
export interface Turns { waiting: string[]; heard: string[] }

export function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/**
 * Tour de rôle : personne ne repasse avant les autres. Ce qui ne peut pas être joué garde sa place.
 * Un identifiant retenu par `hold` reste à sa place, mais n'est plus proposé tant qu'il n'est ni joué ni rendu.
 */
export class Rota {
  readonly turns: Turns;
  readonly #held = new Set<string>();
  readonly #random: () => number;

  /** La file survit aux parties et aux changements de banque : les nouveaux s'y glissent, les disparus en sortent. */
  constructor(ids: readonly string[], saved: Turns | undefined, random: () => number) {
    this.#random = random;
    const known = new Set(ids);
    if (!saved) {
      this.turns = { waiting: shuffle(ids, random), heard: [] };
      return;
    }
    const kept = (list: readonly string[]) => list.filter((id) => known.delete(id));
    this.turns = { waiting: kept(saved.waiting), heard: kept(saved.heard) };
    const { waiting } = this.turns;
    for (const id of known) waiting.splice(Math.floor(random() * (waiting.length + 1)), 0, id);
  }

  next(playable: (id: string) => boolean): string | undefined {
    const ready = (id: string) => !this.#held.has(id) && playable(id);
    const { waiting, heard } = this.turns;
    const found = waiting.find(ready);
    // Une réplique tout juste entendue ne revient pas parce qu'elle est seule à convenir : mieux vaut se taire.
    const fresh = waiting.length + heard.length > 1 ? Math.ceil(heard.length / 3) : 0;
    if (found !== undefined || !heard.slice(0, heard.length - fresh).some(ready)) return found;
    this.#again();
    return this.turns.waiting.find(ready);
  }

  hold(id: string): void { this.#held.add(id); }
  release(id: string): void { this.#held.delete(id); }

  played(id: string): void {
    this.release(id);
    const at = this.turns.waiting.indexOf(id);
    if (at < 0) return;
    this.turns.waiting.splice(at, 1);
    this.turns.heard.push(id);
  }

  wasHeard(id: string): boolean { return this.turns.heard.includes(id); }

  /** Nouveau tour, derrière ce qui attend encore. Le dernier tiers entendu reste hors du premier tiers. */
  #again(): void {
    const { heard } = this.turns;
    const third = Math.ceil(heard.length / 3);
    const old = shuffle(heard.slice(0, -third), this.#random);
    this.turns.waiting.push(...old.slice(0, third), ...shuffle([...old.slice(third), ...heard.slice(-third)], this.#random));
    this.turns.heard = [];
  }
}
