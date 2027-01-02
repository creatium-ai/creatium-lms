import type { GlossaryTerm, PageDoc, PageInline } from '@open-lms/contracts';

/** Words of a page, cut where a term of the glossary stands. */
export type Piece = string | { words: string; term: GlossaryTerm };
export type TermPlaces = ReadonlyMap<object, readonly Piece[]>;

type TextPart = Extract<PageInline, { type: 'text' }>;

const escaped = (term: string): string =>
  term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
const plain = (words: string): string => words.toLowerCase().replace(/\s+/g, ' ');
/** So that "margin" is not found inside "marginal". */
const INSIDE = '[\\p{L}\\p{M}\\p{N}]';

/** The longest first: "gross margin" comes before "margin". */
function finderOf(terms: readonly GlossaryTerm[]): RegExp {
  const words = terms
    .map(({ term }) => term)
    .sort((one, other) => other.length - one.length)
    .map(escaped);
  return new RegExp(`(?<!${INSIDE})(?:${words.join('|')})(?!${INSIDE})`, 'giu');
}

/** A link goes somewhere else already, and code is not prose. */
const isProse = ({ marks = [] }: TextPart): boolean =>
  marks.every(({ type }) => type !== 'link' && type !== 'code');

const isText = (part: object): part is TextPart => 'type' in part && part.type === 'text';
/** Titles stay as they are. So does what opens when it is pressed. */
const isTitle = (part: object): boolean =>
  'type' in part && (part.type === 'heading' || part.type === 'detailsSummary');

function textsOf(part: object): TextPart[] {
  if (isText(part)) {
    return isProse(part) ? [part] : [];
  }
  const inside = 'content' in part && Array.isArray(part.content) ? (part.content as object[]) : [];
  return isTitle(part) ? [] : inside.flatMap(textsOf);
}

/** Cuts one run of words at the terms in it that were not met before, and takes those off `left`. */
function cut(text: string, finder: RegExp, left: Map<string, GlossaryTerm>): Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  for (const { 0: words, index } of text.matchAll(finder)) {
    const term = left.get(plain(words));
    if (term) {
      left.delete(plain(words));
      pieces.push(text.slice(from, index), { words, term });
      from = index + words.length;
    }
  }
  return pieces.length === 0 ? [] : [...pieces, text.slice(from)].filter((piece) => piece !== '');
}

/** Where a page first says each term. Marking every one of them would be in the way of reading. */
export function placesOf(doc: PageDoc, terms: readonly GlossaryTerm[]): TermPlaces {
  const places = new Map<object, readonly Piece[]>();
  if (terms.length === 0) {
    return places;
  }
  const left = new Map(terms.map((term) => [plain(term.term), term]));
  const finder = finderOf(terms);
  for (const part of textsOf(doc)) {
    const pieces = cut(part.text, finder, left);
    if (pieces.length > 0) {
      places.set(part, pieces);
    }
  }
  return places;
}
