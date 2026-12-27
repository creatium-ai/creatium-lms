import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { wordsInJson } from './words.js';

/**
 * The blocks of a page with words in them, those that are lines and those that keep their words in
 * `attrs`. A block of any other type is passed over, as is one that is not as it should be. A type
 * that is added here needs a migration too, which makes the column anew.
 */
const LINES = [
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'taskList',
  'note',
  'table',
  'details',
] as const;
const LABELED = { image: ['alt', 'caption'], button: ['label'], embed: ['title'] } as const;

const anyOf = (path: string, values: readonly string[]): string =>
  `(${values.map((value) => `${path} == "${value}"`).join(' || ')})`;

// `strict`, or every word would be found twice: `lax` looks into each list once more by itself.
const LINE_WORDS = `strict $.content[*] ? ${anyOf('@.type', LINES)}.** ? (@.type == "text" && @.text.type() == "string").text`;
const FOOTNOTES = `strict $.content[*] ? ${anyOf('@.type', LINES)}.** ? (@.type == "footnote" && @.attrs.text.type() == "string").attrs.text`;
const LABELS = `strict $.content[*] ? (${anyOf('@.type', Object.keys(LABELED))} && @.attrs.type() == "object").attrs.keyvalue() ? (${anyOf('@.key', Object.values(LABELED).flat())} && @.value.type() == "string").value`;

// `true`: whatever is wrong with a page, it has fewer words then, and no statement fails.
const found = (doc: SQLWrapper, path: string): SQL =>
  sql`jsonb_path_query_array(${doc}, ${sql.raw(`'${path}'`)}, '{}', true)`;

/** The search words of a page. Written out in full, as Postgres keeps it with the column. */
export const wordsOfPage = (doc: SQLWrapper): SQL =>
  wordsInJson(
    sql`(${found(doc, LINE_WORDS)} || ${found(doc, LABELS)} || ${found(doc, FOOTNOTES)})::text`,
  );

interface Part {
  type?: unknown;
  text?: unknown;
  content?: unknown;
  attrs?: Record<string, unknown> | null;
}

const isPart = (value: unknown): value is Part => typeof value === 'object' && value !== null;
const partsOf = ({ content }: Part): Part[] =>
  Array.isArray(content) ? content.filter(isPart) : [];
const ofType = (types: readonly string[], { type }: Part): boolean =>
  typeof type === 'string' && types.includes(type);

function lineOf(part: Part): string {
  if (part.type === 'text') {
    return typeof part.text === 'string' ? part.text : '';
  }
  if (part.type === 'footnote') {
    return typeof part.attrs?.text === 'string' ? ` ${part.attrs.text} ` : ' ';
  }
  // A space where a line ends, and none inside one: a word can be bold in part.
  return `${partsOf(part).map(lineOf).join('')} `;
}

function labelsOf({ type, attrs }: Part): string {
  const names: readonly string[] = LABELED[type as keyof typeof LABELED];
  const labels = names.map((name) => attrs?.[name]);
  return `${labels.filter((label) => typeof label === 'string').join(' ')} `;
}

/** What a page says, as one line. The same blocks as above, in the order of the page. */
export const textOfPage = (doc: unknown): string =>
  (isPart(doc) ? partsOf(doc) : [])
    .map((block) => {
      if (ofType(LINES, block)) {
        return lineOf(block);
      }
      return ofType(Object.keys(LABELED), block) ? labelsOf(block) : '';
    })
    .join('');
