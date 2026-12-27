type Work = () => Promise<unknown>;

/**
 * Does one thing at a time. The rest wait, and whoever asked for them takes turns: many things of
 * one never come before the first of another.
 */
export class OneAtATime {
  /** In the order of their turns. */
  readonly #waiting = new Map<string, Set<Work>>();
  #isBusy = false;

  /** What it gives back takes the work out of the line. That does nothing once it has begun. */
  add(who: string, work: Work): () => void {
    const own = this.#waiting.get(who) ?? new Set();
    this.#waiting.set(who, own.add(work));
    this.#goOn();
    return () => void own.delete(work);
  }

  #goOn(): void {
    if (this.#isBusy) {
      return;
    }
    for (const [who, own] of this.#waiting) {
      const [work] = own;
      if (work) {
        own.delete(work);
        this.#begin(work, () => this.#toTheEnd(who, own));
        return;
      }
      this.#waiting.delete(who);
    }
  }

  #begin(work: Work, then: () => void): void {
    this.#isBusy = true;
    const ended = () => {
      this.#isBusy = false;
      then();
      this.#goOn();
    };
    work().then(ended, ended);
  }

  /** Behind everybody who came in the meantime. */
  #toTheEnd(who: string, own: Set<Work>): void {
    this.#waiting.delete(who);
    if (own.size > 0) {
      this.#waiting.set(who, own);
    }
  }
}
