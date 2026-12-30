import { indentOf, isBlank, type Line, trimmed } from './lines.js';
import { SAY } from './messages.js';
import { type Read, refused } from './read.js';
import { endsParagraph, isUnderline } from './starts.js';
import { readWords } from './words.js';

const EMPTY_LINE = '[empty line]';
const CODE_INDENT = 4;

/** An odd number of backslashes: the last one breaks the line, it is not one that is written. */
export function breaksAtEnd(text: string): boolean {
  let at = text.length;
  while (text[at - 1] === '\\') {
    at -= 1;
  }
  return (text.length - at) % 2 === 1;
}

/** Spaces at the end stay for the reader of words: two of them break the line. */
const joined = (lines: readonly Line[]): string =>
  trimmed(lines.map(({ text }) => text.slice(indentOf(text))).join('\n'));

/** The line under the names of the columns. After a break it is only words. */
const isTableAt = (lines: readonly Line[], at: number): boolean => {
  const names = lines[at].text;
  const under = lines[at + 1]?.text ?? '';
  return (
    under.includes('|') &&
    names.includes('|') &&
    under.includes('-') &&
    /^[ \t|:-]+$/.test(under) &&
    !breaksAtEnd(names)
  );
};

const endOfBlock = (lines: readonly Line[], from: number): number => {
  let at = from;
  while (at < lines.length && !isBlank(lines[at].text)) {
    at += 1;
  }
  return at;
};

export function endOfParagraph(lines: readonly Line[], from: number): number {
  for (let at = from; at < lines.length; at += 1) {
    const { text } = lines[at];
    if (isTableAt(lines, at)) {
      return at === from ? endOfBlock(lines, from) : at;
    }
    if (at > from && isUnderline(text)) {
      return at + 1;
    }
    if (isBlank(text) || (at > from && endsParagraph(text))) {
      return at;
    }
  }
  return lines.length;
}

export function readParagraph(lines: readonly Line[]): Read {
  const [first] = lines;
  const last = lines[lines.length - 1];
  if (isTableAt(lines, 0)) {
    return refused(first.at, SAY.table);
  }
  if (indentOf(first.text) >= CODE_INDENT) {
    return refused(first.at, SAY.code);
  }
  if (last !== first && isUnderline(last.text)) {
    return refused(last.at, SAY.underlined);
  }
  const source = joined(lines);
  if (source === EMPTY_LINE) {
    return { line: first.at, node: { type: 'paragraph' }, problems: [], notes: [] };
  }
  const { content, problems, notes } = readWords(source, first.at);
  return { line: first.at, node: { type: 'paragraph', content }, problems, notes };
}

/** A heading is one line, or more when each ends in a break. */
export function endOfHeading(lines: readonly Line[], from: number): number {
  let at = from;
  while (at + 1 < lines.length && breaksAtEnd(lines[at].text) && !isBlank(lines[at + 1].text)) {
    at += 1;
  }
  return at + 1;
}

/** Without the signs that can close a heading: `## a ##`. */
function withoutClosing(text: string): string {
  let end = text.length;
  while (text[end - 1] === '#') {
    end -= 1;
  }
  return end === 0 || text[end - 1] === ' ' || text[end - 1] === '\t'
    ? trimmed(text.slice(0, end))
    : text;
}

export function readHeading(lines: readonly Line[]): Read {
  const text = joined(lines);
  const [signs] = /^#+/.exec(text) as RegExpExecArray;
  const source = withoutClosing(trimmed(text.slice(signs.length)));
  const { content, problems, notes } = readWords(source, lines[0].at);
  return {
    line: lines[0].at,
    node: { type: 'heading', attrs: { level: signs.length }, content },
    problems,
    notes,
  };
}
