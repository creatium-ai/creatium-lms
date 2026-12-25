import { sql, type SQL } from 'drizzle-orm';
import { plainText, VOWEL_SIGNS, withoutAccents } from '../search-text.js';

/**
 * What stands between words: ASCII punctuation. Gone first, so that Postgres sees words and numbers
 * only: it would keep `v2.0` or `and/or` whole.
 */
const BETWEEN = '[!-/:-@\\[-`{-~]';
/** In JSON also what it writes for a quote, a backslash or a line break. */
const BETWEEN_IN_JSON = `\\\\u[0-9a-f]{4}|\\\\.|${BETWEEN}`;
/** A page is no longer. Postgres refuses a text with more than a megabyte of different words. */
const MOST = 200_000;

const wordsBetween = (text: SQL, between: string): SQL => {
  const spaced = sql`regexp_replace(${text}, ${sql.raw(`'${between}', ' ', 'g'`)})`;
  return sql`to_tsvector('simple'::regconfig, left(${withoutAccents(spaced, VOWEL_SIGNS)}, ${sql.raw(String(MOST))}))`;
};

/** The words of a text, in any language: whole, in small letters and without accents. */
export const wordsIn = (text: SQL): SQL => wordsBetween(text, BETWEEN);
/** The same, of a text that is JSON. */
export const wordsInJson = (json: SQL): SQL => wordsBetween(json, BETWEEN_IN_JSON);

const WORD = /[\p{L}\p{N}\p{M}]+/gu;
const MAX_TERMS = 12;

export const plainWord = (word: string): string => plainText(word, VOWEL_SIGNS).toLowerCase();

/** The words of what a person typed, each once. */
export const termsOf = (typed: string): string[] =>
  [...new Set((typed.match(WORD) ?? []).map(plainWord).filter(Boolean))].slice(0, MAX_TERMS);

/** Text with every one of these words in it, or a longer one that starts as it does. */
export const queryOf = (terms: readonly string[]): SQL =>
  // Only letters and digits are left in a term, so nothing in it means anything to Postgres.
  sql`to_tsquery('simple'::regconfig, ${terms.map((term) => `'${term}':*`).join(' & ')})`;

/** A piece of text, and the words in it that were looked for: from here, up to there. */
export interface Piece {
  text: string;
  marks: [from: number, to: number][];
}

const BEFORE = 60;
const LONGEST = 180;
const CUT = '…';

interface Word {
  from: number;
  to: number;
}

function* foundIn(text: string, terms: readonly string[]): Generator<Word> {
  for (const { 0: word, index } of text.matchAll(WORD)) {
    const plain = plainWord(word);
    if (terms.some((term) => plain.startsWith(term))) {
      yield { from: index, to: index + word.length };
    }
  }
}

/** Where a word starts or ends near here, so that none is cut in two. */
function startNear(text: string, first: number): number {
  const wanted = Math.max(0, first - BEFORE);
  const space = wanted === 0 ? -1 : text.indexOf(' ', wanted);
  return space === -1 || space >= first ? Math.min(wanted, first) : space + 1;
}

function endNear(text: string, start: number, atLeast: number): number {
  const wanted = start + LONGEST;
  if (wanted >= text.length) {
    return text.length;
  }
  return Math.max(text.lastIndexOf(' ', wanted), Math.min(atLeast, wanted));
}

/** A short piece around the first of these words. Null when the text has none of them. */
export function pieceOf(given: string, terms: readonly string[]): Piece | null {
  const text = given.replace(/\s+/g, ' ').trim();
  const [first] = foundIn(text, terms);
  if (!first) {
    return null;
  }
  const start = startNear(text, first.from);
  const end = endNear(text, start, first.to);
  const lead = start > 0 ? CUT : '';
  const shown = text.slice(start, end);
  return {
    text: `${lead}${shown.trimEnd()}${end < text.length ? CUT : ''}`,
    marks: [...foundIn(shown, terms)].map(({ from, to }) => [from + lead.length, to + lead.length]),
  };
}
