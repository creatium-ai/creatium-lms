import { indentOf, isBlank, trimmed, withoutTabs } from './lines.js';
import { mediaOf } from './media.js';

export type StartKind =
  'code' | 'rule' | 'heading' | 'quote' | 'list' | 'media' | 'reference' | 'paragraph';

/** The sign or number a list item starts with. */
export interface Marker {
  indent: number;
  /** Items with another sign belong to another list. */
  sign: string;
  number?: number;
  /** The box of a checklist, ticked or not. */
  checked?: boolean;
  /** How far in the words of the item stand. */
  offset: number;
  words: string;
}

const MARKER = /^(?:([-*+])|(\d{1,9})([.)]))(?=[ \t]|$)/;
const BOX = /^\[([ xX])\](?:[ \t]+|$)/;
/** With more spaces than this, they are not there to line up the words. */
const MAX_GAP = 4;

const isRule = (text: string): boolean =>
  /^ *[-*_][-*_ \t]+$/.test(text) && /^(?:-{3,}|\*{3,}|_{3,})$/.test(text.replace(/[ \t]+/g, ''));

function withoutBox(words: string, hasBullet: boolean): Pick<Marker, 'checked' | 'words'> {
  const box = hasBullet ? BOX.exec(words) : null;
  return box ? { checked: box[1] !== ' ', words: words.slice(box[0].length) } : { words };
}

export function markerOf(text: string): Marker | undefined {
  const indent = indentOf(text);
  const found = MARKER.exec(text.slice(indent));
  if (!found || isRule(text)) {
    return undefined;
  }
  const [marker, bullet, number, close] = found;
  const rest = withoutTabs(text.slice(indent + marker.length));
  const gap = indentOf(rest);
  const wide = gap === 0 || gap > MAX_GAP || isBlank(rest);
  return {
    indent,
    sign: bullet ?? close,
    ...(number !== undefined && { number: Number(number) }),
    offset: indent + marker.length + (wide ? 1 : gap),
    ...withoutBox(rest.slice(gap), bullet !== undefined),
  };
}

const NOTE = /^\[(?:an? [a-z0-9 ]+: [a-z ]+, kept as it is|empty line)\]/;

/**
 * How a line that starts something other than words looks, without the spaces before it. The first
 * that fits counts: `- - -` is a line, not a list.
 */
const STARTS: [StartKind, (text: string) => boolean][] = [
  ['code', (text) => /^(?:`{3,}[^`]*|~{3,}[^~]*)$/.test(text)],
  ['rule', isRule],
  ['heading', (text) => /^#{1,6}(?:[ \t]|$)/.test(text)],
  ['quote', (text) => text.startsWith('>')],
  ['list', (text) => MARKER.test(text)],
  ['media', (text) => /^[!@]\[/.test(text) && /[)\]]$/.test(text) && mediaOf(text) !== undefined],
  ['reference', (text) => /^\[[^[\]\\]+\]:/.test(text) && !NOTE.test(text)],
];

/** Most lines are words, and are known by their first sign. */
const CAN_START = /^[`~*_+\-#>\d![@]/;

export function startOf(line: string): StartKind {
  const text = trimmed(line);
  if (!CAN_START.test(text)) {
    return 'paragraph';
  }
  return STARTS.find(([, starts]) => starts(text))?.[0] ?? 'paragraph';
}

/** `===` or `---` right under words, which would make a heading of them. */
export const isUnderline = (line: string): boolean => /^(?:=+|-+)$/.test(trimmed(line));

/** Under words, `2024.` is most likely the next word, and an address can be one too. */
export function endsParagraph(line: string): boolean {
  const kind = startOf(line);
  if (kind === 'list') {
    const { number, words } = markerOf(line) as Marker;
    return (number === undefined || number === 1) && !isBlank(words);
  }
  return kind !== 'paragraph' && kind !== 'reference';
}
