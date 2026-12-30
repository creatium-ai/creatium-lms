import { looksLikeAddress, matchAt, targetAt } from './address.js';
import { SAY } from './messages.js';
import { report, type Scan, take } from './scan.js';

/** One of the notes `markdown/nodes.ts` writes. The words of an author have a backslash there. */
const NOTE = /\[an? [a-z0-9 ]{1,90}: (?:not shown|too long to show) here, kept as it is\]/y;
const AUTOLINK = /<(https?:\/\/[^\s<>]*)>/iy;

export function openAngle(scan: Scan): void {
  const { source, at, line } = scan;
  const found = matchAt(AUTOLINK, source, at);
  if (found) {
    const end = scan.tokens.length + 2;
    const [, address] = found;
    scan.tokens.push(
      { kind: 'link', before: '', label: address, address, hasTitle: false, line, end },
      { kind: 'text', text: address },
      { kind: 'end' },
    );
    scan.at += found[0].length;
    return;
  }
  if (/[a-z/!?]/i.test(source[at + 1] ?? '') && scan.last.angle > at) {
    report(scan, SAY.html);
  }
  take(scan, 1);
}

export function openBracket(scan: Scan): void {
  const note = scan.source[scan.at] === '[' && matchAt(NOTE, scan.source, scan.at)?.[0];
  if (note) {
    scan.tokens.push({ kind: 'note', note });
    scan.at += note.length;
    return;
  }
  const before = scan.source[scan.at] === '[' ? '' : scan.source[scan.at];
  const from = scan.at + before.length + 1;
  scan.brackets.push({ before, token: scan.tokens.length, from });
  scan.tokens.push({ kind: 'text', text: `${before}[`, isBracket: true });
  scan.at = from;
}

/** `!` and `@` only mean something right before a bracket. */
export const beforeBracket = (scan: Scan): void =>
  scan.source[scan.at + 1] === '[' ? openBracket(scan) : take(scan, 1);

export function closeBracket(scan: Scan): void {
  const bracket = scan.brackets.pop();
  const next = scan.at + 1;
  const target = bracket && scan.source[next] === '(' ? targetAt(scan.source, next) : undefined;
  if (!bracket || !target) {
    if (bracket && looksLikeAddress(scan.source, next)) {
      report(scan, SAY.link);
    }
    return take(scan, 1);
  }
  const { address, hasTitle, end } = target;
  scan.tokens[bracket.token] = {
    kind: 'link',
    before: bracket.before,
    label: scan.source.slice(bracket.from, scan.at),
    address,
    hasTitle,
    line: scan.line,
    end: scan.tokens.length,
  };
  scan.tokens.push({ kind: 'end' });
  // No link stands in a link, so the brackets around this one are only words.
  scan.brackets = [];
  scan.at = end;
}
