/** Réponses au scrutin en cours : une par votant, la dernière remplace la précédente. `null` passe son tour. */
export class BallotRepository {
  readonly #byVoter = new Map<string, string | null>();

  cast(voter: string, target: string | null): void { this.#byVoter.set(voter, target); }
  choiceOf(voter: string): string | null { return this.#byVoter.get(voter) ?? null; }
  hasPassed(voter: string): boolean { return this.#byVoter.get(voter) === null; }
  countFor(target: string): number { return this.#cast((choice) => choice === target); }
  /** Voix exprimées, sans les personnes qui passent. */
  get votes(): number { return this.#cast((choice) => choice !== null); }
  /** Réponses reçues, y compris celles qui passent. */
  get size(): number { return this.#byVoter.size; }
  clear(): void { this.#byVoter.clear(); }

  #cast(counts: (choice: string | null) => boolean): number { return [...this.#byVoter.values()].filter(counts).length; }
}
