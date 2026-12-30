import {
  MAX_PAGE_LENGTH,
  MAX_PAGE_PICTURES,
  MAX_PAGE_VIDEOS,
  type PageBlock,
  PageDocInput,
} from '@open-lms/contracts';
import { pageReads } from './blocks.js';
import { withPageLevels } from './levels.js';
import { type Line, toLines } from './lines.js';
import { withLooks } from './looks.js';
import { SAY } from './messages.js';
import { type Problem } from './read.js';
import { type Placed, withUnseen } from './unseen.js';

export type PageReading = { ok: true; blocks: PageBlock[] } | { ok: false; problems: string[] };

const MAX_PROBLEMS = 10;
/** Each sign of a page can take a backslash here, so the text can be longer than the page. */
const MAX_MARKDOWN_LENGTH = 2 * MAX_PAGE_LENGTH;

const refusal = (problems: readonly Problem[]): PageReading => {
  const inOrder = [...problems].sort((a, b) => a.line - b.line);
  const said = [...new Set(inOrder.map(({ line, message }) => `Line ${line}: ${message}`))];
  const more = said.length - MAX_PROBLEMS;
  return {
    ok: false,
    problems: more > 0 ? [...said.slice(0, MAX_PROBLEMS), `and ${more} more`] : said,
  };
};

const badCharacters = (lines: readonly Line[]): Problem[] =>
  lines.flatMap(({ text, at }) =>
    /[\0\p{Cs}]/u.test(text) ? [{ line: at, message: SAY.character }] : [],
  );

const typeOf = (block: unknown): unknown => (block as { type?: unknown } | null)?.type;

function tooMany(placed: readonly Placed[], type: string, most: number, message: string) {
  const over = placed.filter(({ block }) => typeOf(block) === type).at(most);
  return over ? [{ line: over.line, message }] : [];
}

/** The first block that is over the length of a page, counted as the contract does. */
function tooLong(placed: readonly Placed[]): Problem[] {
  let length = JSON.stringify({ type: 'doc', content: [] }).length - 1;
  const over = placed.find(({ block }) => {
    length += JSON.stringify(block).length + 1;
    return length > MAX_PAGE_LENGTH;
  });
  return over ? [{ line: over.line, message: SAY.tooLong }] : [];
}

const overLimits = (placed: readonly Placed[]): Problem[] => [
  ...tooLong(placed),
  ...tooMany(placed, 'image', MAX_PAGE_PICTURES, SAY.pictures),
  ...tooMany(placed, 'video', MAX_PAGE_VIDEOS, SAY.videos),
];

/** The contract has the last word on every block that is new. */
function checked(placed: readonly Placed[]): PageReading {
  const written = placed.filter(({ putBack }) => !putBack);
  const doc = PageDocInput.safeParse({ type: 'doc', content: written.map(({ block }) => block) });
  if (!doc.success) {
    const lineOf = ({ path }: { path: PropertyKey[] }) => written[Number(path[1] ?? 0)]?.line ?? 1;
    return refusal(doc.error.issues.map((issue) => ({ line: lineOf(issue), message: SAY.other })));
  }
  const fresh = doc.data.content.values();
  return {
    ok: true,
    blocks: placed.map(({ block, putBack }) =>
      putBack ? (block as PageBlock) : (fresh.next().value as PageBlock),
    ),
  };
}

/**
 * Reads the Markdown an assistant sends for a page: the blocks of the page, or what does not fit,
 * line by line and each with how to write it instead. Never a page with something left out.
 *
 * Two rules for the route that uses it:
 *
 * - The blocks that are new fit `PageDocInput`. A block that is put back from `old` is the same
 *   object, not checked, because this version may not know its kind. So the whole page still goes
 *   through `PageDocInput` before it is saved, and that has the last word.
 * - `markdown` is taken as everything that stands in place of `old`. When the assistant has read or
 *   writes only a part of a page (`partOf`), pass only the blocks of that part and put the others
 *   around the answer. Else those it never saw would be gone.
 */
export function pageFromMarkdown(markdown: string, old: readonly unknown[]): PageReading {
  if (markdown.length > MAX_MARKDOWN_LENGTH) {
    return refusal([{ line: 1, message: SAY.tooLong }]);
  }
  const lines = toLines(markdown);
  const reads = withPageLevels(pageReads(lines));
  const { placed, problems } = withUnseen(reads, old, lines.length);
  withLooks(placed, old);
  const all = [...badCharacters(lines), ...problems, ...overLimits(placed)];
  return all.length > 0 ? refusal(all) : checked(placed);
}
