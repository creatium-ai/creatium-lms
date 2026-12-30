import { type Target } from './address.js';
import { type Problem } from './read.js';

export interface RunToken {
  kind: 'run';
  sign: string;
  size: number;
  /** Words follow, so it can start a mark. Words stand before it, so it can end one. */
  opens: boolean;
  closes: boolean;
}
export interface LinkToken extends Pick<Target, 'address' | 'hasTitle'> {
  kind: 'link';
  before: string;
  /** What stands between the square brackets, as it was written. */
  label: string;
  line: number;
  /** The token that ends it. */
  end: number;
}
interface TextToken {
  kind: 'text';
  text: string;
  /** A bracket: it can still become the start of a link, so no words are added to it. */
  isBracket?: true;
}
export type Token =
  TextToken | { kind: 'break' | 'end' } | { kind: 'note'; note: string } | RunToken | LinkToken;

interface Bracket {
  before: string;
  token: number;
  from: number;
}

export interface Tokens {
  tokens: Token[];
  problems: Problem[];
}

/** How far the reader of words is. */
export interface Scan extends Tokens {
  source: string;
  at: number;
  line: number;
  /** Square brackets that are still open. */
  brackets: Bracket[];
  /** The last place of each sign, so none is looked for in vain again and again. */
  last: { tick: number; angle: number; strike: number };
}

export function addText(scan: Scan, text: string): void {
  const last = scan.tokens.at(-1);
  if (last?.kind === 'text' && !last.isBracket) {
    last.text += text;
  } else if (text !== '') {
    scan.tokens.push({ kind: 'text', text });
  }
}

/** Takes `length` characters as words. */
export function take(scan: Scan, length: number): void {
  addText(scan, scan.source.slice(scan.at, scan.at + length));
  scan.at += length;
}

export const report = ({ problems, line }: Scan, message: string): void => {
  const last = problems.at(-1);
  if (last?.line !== line || last.message !== message) {
    problems.push({ line, message });
  }
};
