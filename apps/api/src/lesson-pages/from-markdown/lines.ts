/** One line of what was sent, and which one it was there. */
export interface Line {
  text: string;
  at: number;
}

const TAB = 4;

/** Only these count as nothing. A no-break space is something an author wrote. */
const isSpace = (sign: string | undefined): boolean => sign === ' ' || sign === '\t';

// Loops, not patterns: these run several times for each line of a text.
function startOfWords(text: string): number {
  let at = 0;
  while (isSpace(text[at])) {
    at += 1;
  }
  return at;
}

export const isBlank = (text: string): boolean => startOfWords(text) === text.length;

export function trimmed(text: string): string {
  const start = startOfWords(text);
  let end = text.length;
  while (end > start && isSpace(text[end - 1])) {
    end -= 1;
  }
  return text.slice(start, end);
}

/** Spaces for the tabs a line starts with, so how far in it stands can be counted. */
export function withoutTabs(text: string): string {
  const start = text.slice(0, startOfWords(text));
  if (!start.includes('\t')) {
    return text;
  }
  let width = 0;
  for (const sign of start) {
    width += sign === '\t' ? TAB - (width % TAB) : 1;
  }
  return ' '.repeat(width) + text.slice(start.length);
}

/** How far in a line without tabs stands. */
export const indentOf = startOfWords;

/** The line without the first `count` spaces, or as many as it has. */
export const outdented = ({ text, at }: Line, count: number): Line => ({
  text: text.slice(Math.min(count, indentOf(text))),
  at,
});

const OPENS_ANSWER = /^(`{3,}|~{3,})[ \t]*(?:markdown|md)?$/i;

/** Some assistants put a whole answer in a fence. Its lines are emptied, so the others keep their number. */
function withoutFence(lines: readonly Line[]): Line[] {
  const written = lines.filter(({ text }) => !isBlank(text));
  const [first, last] = [written[0], written.at(-1)];
  const fence = first && OPENS_ANSWER.exec(trimmed(first.text))?.[1];
  const closes = (text: string) =>
    fence !== undefined && text.startsWith(fence) && trimmed(text).split(fence[0]).join('') === '';
  if (!last || last === first || written.slice(1).find(({ text }) => closes(text)) !== last) {
    return [...lines];
  }
  return lines.map((line) => (line === first || line === last ? { ...line, text: '' } : line));
}

export function toLines(markdown: string): Line[] {
  const lines = markdown
    .replace(/^\ufeff/, '')
    .split(/\r\n|\r|\n/)
    .map((text, at) => ({ text: withoutTabs(text), at: at + 1 }));
  return withoutFence(lines);
}
