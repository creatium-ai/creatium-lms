/** For a selector or a value. Every pattern here runs over no more than this. */
export const LONGEST = 1000;
/** A variable may name another, which names another. Real websites need three or four. */
const DEEPEST = 12;
/** For a whole website. A large one fills in some ten thousand. */
const MOST_STEPS = 50_000;
/** Of everything that is filled in, for a whole website. */
const MOST_FILLED = 1_000_000;
const VARIABLE = /var\(\s*(--[\w-]+)\s*(?:,([^()]*(?:\([^()]*\)[^()]*)*))?\)/gi;

/** The variables of a page. Each value is filled in once, however often it is used. */
export class Variables {
  private readonly known = new Map<string, string>();
  private steps = 0;
  private filledIn = 0;

  constructor(readonly said: ReadonlyMap<string, string>) {}

  /** A value with its variables filled in. */
  filled(value: string, depth = 0): string {
    if (!value.includes('var(')) {
      return value;
    }
    const known = this.known.get(value);
    if (known !== undefined || depth > DEEPEST || this.filledIn > MOST_FILLED) {
      return known ?? '';
    }
    // Until it is done, so that a variable that names itself finds nothing.
    this.known.set(value, '');
    const filled = this.put(value, depth);
    this.filledIn += filled.length;
    this.known.set(value, filled);
    return filled;
  }

  private put(value: string, depth: number): string {
    let room = LONGEST;
    const put = (_all: string, name: string, other = ''): string => {
      this.steps += 1;
      if (room <= 0 || this.steps > MOST_STEPS) {
        return '';
      }
      const text = this.filled(this.said.get(name.toLowerCase()) ?? other.trim(), depth + 1);
      // Variables that each name the next one twice would grow without end.
      room -= text.length;
      return text;
    };
    return value.replace(VARIABLE, put).slice(0, LONGEST);
  }
}
