import { type RunToken, type Token } from './scan.js';

export type Mark = 'bold' | 'italic' | 'underline';

/** What a run of signs does where it stands. */
export interface Turn {
  ends: Mark[];
  starts: Mark[];
  /** Signs that turned out to mark nothing, so they are words. */
  words: string;
}

const STARS: [Mark, number][] = [
  ['bold', 2],
  ['italic', 1],
];
const PARTS: Record<string, [Mark, number][]> = {
  '*': STARS,
  _: STARS,
  '+': [['underline', 2]],
};

/** Three stars are two marks at once. */
const partsOf = ({ sign, size }: RunToken) =>
  PARTS[sign].filter(([, part]) => (size & part) === part);

interface Started {
  turn: Turn;
  /** How much was said before it: a mark with no words in it is none. */
  said: number;
}

/**
 * Finds the pairs of signs from `from` up to `to`. Each kind of mark is a switch of its own, not a
 * pair of brackets as in most readers, because marks on a page can overlap: `**a++b**c++`.
 */
export function turnsIn(tokens: readonly Token[], from: number, to: number): Map<number, Turn> {
  const turns = new Map<number, Turn>();
  const started = new Map<string, Started>();
  let said = 0;

  const turnAt = (run: RunToken): Turn => {
    const turn: Turn = { ends: [], starts: [], words: '' };
    for (const [name, size] of partsOf(run)) {
      const key = run.sign + name;
      const start = started.get(key);
      if (start && run.closes && said > start.said) {
        start.turn.starts.push(name);
        start.turn.words = start.turn.words.slice(size);
        turn.ends.push(name);
        started.delete(key);
        continue;
      }
      turn.words += run.sign.repeat(size);
      if (!start && run.opens) {
        started.set(key, { turn, said });
      }
    }
    return turn;
  };

  for (let at = from; at < to; at += 1) {
    const token = tokens[at];
    if (token.kind === 'run') {
      turns.set(at, turnAt(token));
    } else if (token.kind !== 'text' || token.text !== '') {
      said += 1;
      // What is inside a link has marks of its own.
      at = token.kind === 'link' ? token.end : at;
    }
  }
  return turns;
}
