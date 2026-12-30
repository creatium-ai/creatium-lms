import { addressOf, escapePlaces, escapeText, isWebAddress } from './escape.js';
import { type PageNode, noteFor, notesOnOthers, toNode } from './nodes.js';

/** Marks that stand on both sides of the words, the outer one first. */
const SIGNS = [
  ['underline', '++'],
  ['bold', '**'],
  ['italic', '*'],
] as const;
type Sign = (typeof SIGNS)[number];

const BREAK = '\\\n';
/** A gap holds only spaces and breaks, and the last break of a text has no line after it. */
const hasBreak = (gap: string): boolean => gap.includes('\\');

/** Words that wear the same marks. */
interface Run {
  text: string;
  signs: Sign[];
  href?: string;
  /** What stands after the words: a note for each mark this build does not know. */
  notes: string;
}

/** What is not words: it stands where it is, whatever marks are around it. */
type Piece = Run | { gap: string } | { note: string };

const isRun = (piece: Piece | undefined): piece is Run => piece !== undefined && 'signs' in piece;

function unknownMark(mark: PageNode): string {
  if (SIGNS.some(([name]) => name === mark.type)) {
    return notesOnOthers(mark, []);
  }
  return mark.type === 'link' && isWebAddress(mark.attrs.href)
    ? notesOnOthers(mark, ['href'])
    : noteFor(mark.type);
}

function toRun(node: PageNode): Run {
  const marks = node.marks.map(toNode);
  const link = marks.find(({ type, attrs }) => type === 'link' && isWebAddress(attrs.href));
  return {
    text: node.text,
    signs: SIGNS.filter(([name]) => marks.some(({ type }) => type === name)),
    ...(link && { href: link.attrs.href as string }),
    notes: marks.map(unknownMark).join(''),
  };
}

function toPiece(value: unknown): Piece {
  const node = toNode(value);
  if (node.type === 'hardBreak') {
    return { gap: BREAK };
  }
  return node.type === 'text' ? toRun(node) : { note: noteFor(node.type) };
}

const wearSame = (a: Run, b: Run): boolean =>
  a.href === b.href && a.notes === b.notes && a.signs.join() === b.signs.join();

/** Joined, so the escaping sees a text whole however many parts the editor kept it in. */
function joined(pieces: readonly Piece[]): Piece[] {
  const all: Piece[] = [];
  for (const piece of pieces) {
    const last = all.at(-1);
    if (isRun(piece) && isRun(last) && wearSame(last, piece)) {
      all[all.length - 1] = { ...last, text: last.text + piece.text };
    } else {
      all.push(piece);
    }
  }
  return all;
}

const isSpace = (sign: string | undefined): boolean => sign === ' ' || sign === '\t';

/** Spaces at the edges of words go outside the marks: `** a **` would not read as bold. */
function apart(piece: Piece): Piece[] {
  if (!isRun(piece)) {
    return [piece];
  }
  const text = escapeText(piece.text);
  let start = 0;
  let end = text.length;
  while (isSpace(text[start])) {
    start += 1;
  }
  while (end > start && isSpace(text[end - 1])) {
    end -= 1;
  }
  const words = start < end ? [{ ...piece, text: text.slice(start, end) }] : [];
  return [{ gap: text.slice(0, start) }, ...words, { gap: text.slice(end) }];
}

const NONE: Run = { text: '', signs: [], notes: '' };
const signsOf = (signs: readonly Sign[]): string => signs.map(([, sign]) => sign).join('');

/** What closes after `from` and what opens before `to`. Inside a link every mark starts anew. */
function between(from: Run, to: Run): [string, string] {
  const same = from.href === to.href;
  const kept = (sign: Sign, other: Run) => same && other.signs.includes(sign);
  const closing = from.signs.filter((sign) => !kept(sign, to)).reverse();
  const opening = to.signs.filter((sign) => !kept(sign, from));
  const notes = same && from.notes === to.notes ? '' : from.notes;
  const linkEnd = !same && from.href !== undefined ? `](${addressOf(from.href)})` : '';
  const linkStart = !same && to.href !== undefined ? '[' : '';
  return [signsOf(closing) + linkEnd + notes, linkStart + signsOf(opening)];
}

const tidyGap = (gap: string): string => (hasBreak(gap) ? gap.replace(/[ \t]/g, '') : gap);

/** The words of a paragraph or a heading. Empty when it has none. */
export function inlineMarkdown(content: readonly unknown[]): string {
  let written = '';
  let gap = '';
  let last = NONE;
  const go = (to: Run) => {
    const [close, open] = between(last, to);
    const space = written === '' && !hasBreak(gap) ? '' : tidyGap(gap);
    written += close + space + open + to.text;
    gap = '';
    last = to;
  };
  for (const piece of joined(content.map(toPiece)).flatMap(apart)) {
    if ('gap' in piece) {
      gap += piece.gap;
    } else {
      go(isRun(piece) ? piece : { ...NONE, text: piece.note });
    }
  }
  gap = gap.replace(/[ \t]/g, '').replace(/\n$/, '');
  go(NONE);
  return escapePlaces(written);
}
