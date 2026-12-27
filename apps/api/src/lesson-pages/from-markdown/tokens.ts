import { matchAt } from './address.js';
import { beforeBracket, closeBracket, openAngle, openBracket } from './links.js';
import { SAY } from './messages.js';
import { ENTITY, signOf } from './plain.js';
import { addText, report, type Scan, take, type Tokens } from './scan.js';

const PLAIN_RUN = /[^\\`*_+~<&![\]@ \t\n]+/y;
const PUNCTUATION = /[!-/:-@[-`{-~]/;
const LETTER = /[\p{L}\p{N}]/u;

function addBreak(scan: Scan, length: number): void {
  scan.tokens.push({ kind: 'break' });
  scan.at += length;
  scan.line += 1;
}

function backslash(scan: Scan): void {
  const next = scan.source[scan.at + 1];
  if (next === undefined || next === '\n') {
    addBreak(scan, 2);
  } else if (PUNCTUATION.test(next)) {
    addText(scan, next);
    scan.at += 2;
  } else {
    take(scan, 1);
  }
}

function space(scan: Scan): void {
  const [spaces] = matchAt(/[ \t]*/y, scan.source, scan.at) as RegExpExecArray;
  if (scan.source[scan.at + spaces.length] !== '\n') {
    take(scan, spaces.length);
  } else if (spaces.length > 1) {
    addBreak(scan, spaces.length + 1);
  } else {
    scan.at += spaces.length;
    addText(scan, ' ');
    scan.at += 1;
    scan.line += 1;
  }
}

const runAt = ({ source, at }: Scan): number => {
  let end = at;
  while (source[end] === source[at]) {
    end += 1;
  }
  return end - at;
};

const SIZES: Record<string, readonly number[]> = { '*': [1, 2, 3], _: [1, 2, 3], '+': [2] };

function mark(scan: Scan): void {
  const { source, at } = scan;
  const sign = source[at];
  const size = runAt(scan);
  if (!SIZES[sign].includes(size)) {
    return take(scan, size);
  }
  const before = source[at - 1] ?? ' ';
  const after = source[at + size] ?? ' ';
  // `snake_case_name` is one word, where `2*3*4` would be a mark.
  const inWord = (one: string) => sign === '_' && LETTER.test(one);
  scan.tokens.push({
    kind: 'run',
    sign,
    size,
    opens: !/[ \t\n]/.test(after) && !inWord(before),
    closes: !/[ \t\n]/.test(before) && !inWord(after),
  });
  scan.at += size;
}

const refusedPair =
  (last: 'tick' | 'strike', shortest: number, message: string) =>
  (scan: Scan): void => {
    const size = runAt(scan);
    if (size >= shortest && scan.last[last] >= scan.at + size) {
      report(scan, message);
    }
    take(scan, size);
  };

function entity(scan: Scan): void {
  const found = matchAt(ENTITY, scan.source, scan.at);
  if (found) {
    addText(scan, signOf(found));
    scan.at += found[0].length;
  } else {
    take(scan, 1);
  }
}

const READERS = new Map<string, (scan: Scan) => void>([
  ['\\', backslash],
  [' ', space],
  ['\t', space],
  ['\n', space],
  ['*', mark],
  ['_', mark],
  ['+', mark],
  ['`', refusedPair('tick', 1, SAY.code)],
  ['~', refusedPair('strike', 2, SAY.struck)],
  ['<', openAngle],
  ['&', entity],
  ['[', openBracket],
  ['!', beforeBracket],
  ['@', beforeBracket],
  [']', closeBracket],
]);

/** The words of a block, cut where something can change. Goes over them once, and never back. */
export function tokensOf(source: string, line: number): Tokens {
  const last = {
    tick: source.lastIndexOf('`'),
    angle: source.lastIndexOf('>'),
    strike: source.lastIndexOf('~~'),
  };
  const scan: Scan = { source, at: 0, line, tokens: [], problems: [], brackets: [], last };
  while (scan.at < source.length) {
    const read = READERS.get(source[scan.at]);
    if (read) {
      read(scan);
    } else {
      take(scan, (matchAt(PLAIN_RUN, source, scan.at) as RegExpExecArray)[0].length);
    }
  }
  return { tokens: scan.tokens, problems: scan.problems };
}
