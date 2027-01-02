type Work = () => Promise<unknown>;
/** What waits, by who asked for it, in the order of their turns. */
type Line = Map<string, Set<Work>>;

interface Turn {
  line: Line;
  who: string;
  work: Work;
}

function nextTurn(line: Line): Turn | undefined {
  for (const [who, own] of line) {
    const [work] = own;
    if (work) {
      own.delete(work);
      return { line, who, work };
    }
    line.delete(who);
  }
  return undefined;
}

/** Behind everybody who came while their turn lasted. */
function toTheEnd({ line, who }: Turn): void {
  const own = line.get(who);
  line.delete(who);
  if (own && own.size > 0) {
    line.set(who, own);
  }
}

/**
 * Does one thing at a time. The rest wait, and whoever asked for them takes turns: many things of
 * one never come before the first of another. What is urgent goes next, but not twice in a row
 * while something else waits, so neither kind can hold up the other for good.
 */
export class OneAtATime {
  readonly #urgent: Line = new Map();
  readonly #usual: Line = new Map();
  #isBusy = false;
  #wasUrgent = false;

  /** What it gives back takes the work out of the line. That does nothing once it has begun. */
  add(who: string, work: Work, isUrgent = false): () => void {
    const line = isUrgent ? this.#urgent : this.#usual;
    const own = line.get(who) ?? new Set();
    line.set(who, own.add(work));
    this.#goOn();
    return () => void own.delete(work);
  }

  #goOn(): void {
    if (this.#isBusy) {
      return;
    }
    const [first, second] = this.#wasUrgent
      ? [this.#usual, this.#urgent]
      : [this.#urgent, this.#usual];
    const turn = nextTurn(first) ?? nextTurn(second);
    if (turn) {
      this.#begin(turn);
    }
  }

  #begin(turn: Turn): void {
    this.#isBusy = true;
    this.#wasUrgent = turn.line === this.#urgent;
    const ended = () => {
      this.#isBusy = false;
      toTheEnd(turn);
      this.#goOn();
    };
    turn.work().then(ended, ended);
  }
}
