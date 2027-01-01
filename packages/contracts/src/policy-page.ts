import type { z } from 'zod';
import { PageDoc, PageDocInput, type PageInline, type PageParagraph } from './courses/page.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';

/** The words of one policy, however they look. About ten printed pages. A longer one is a link. */
export const MAX_POLICY_TEXT = 30_000;

/** What a policy is made of: words, lists and tables. Nothing that is a file or another site. */
const POLICY_PARTS: ReadonlySet<string> = new Set([
  ...['paragraph', 'heading', 'blockquote', 'horizontalRule', 'text', 'hardBreak'],
  ...['bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem'],
  ...['table', 'tableRow', 'tableHeader', 'tableCell'],
]);

/** Any part of a page. Its shape was checked before it is read like this. */
interface Part {
  type: string;
  text?: string;
  content?: readonly Part[];
}

const partsIn = (parts: readonly Part[]): Part[] =>
  parts.flatMap((part) => [part, ...partsIn(part.content ?? [])]);
const partsOf = ({ content }: PageDoc): Part[] => partsIn(content as readonly Part[]);

const isPolicy = (doc: PageDoc): boolean =>
  doc.book === undefined && partsOf(doc).every(({ type }) => POLICY_PARTS.has(type));
const NOT_A_PART = 'A policy holds only words, lists and tables';

/** All words of a page, without how they look. */
export const policyWords = (doc: PageDoc): string =>
  partsOf(doc)
    .map(({ text }) => text ?? '')
    .join('');

/** The page of a policy as its author sends it. */
export const PolicyDocInput: z.ZodType<PageDoc, PageDoc> = PageDocInput.refine(isPolicy, NOT_A_PART)
  .refine((doc) => policyWords(doc).length <= MAX_POLICY_TEXT, 'The policy is too long')
  .refine((doc) => canBeSeen(policyWords(doc)), NOT_SEEN);

/** The page of a policy as it is kept: read by this shape each time it is sent on. */
export const PolicyDoc: z.ZodType<PageDoc, PageDoc> = PageDoc.refine(isPolicy, NOT_A_PART);

const BETWEEN_PARAGRAPHS = /\n(?:[ \t]*\n)+/;

/** A page draws the spaces at the start of a line as nothing. These it keeps, so `a)` stays under `1.`. */
const withIndent = (line: string): string =>
  line.replace(/^[ \t]+(?=\S)/, (start) =>
    start.replaceAll('\t', '    ').replaceAll(' ', '\u00a0'),
  );

function paragraphOf(text: string): PageParagraph {
  const content = text
    .split('\n')
    .flatMap((line, at): PageInline[] => [
      ...(at > 0 ? [{ type: 'hardBreak' } as const] : []),
      ...(line ? [{ type: 'text', text: withIndent(line) } as const] : []),
    ]);
  return { type: 'paragraph', content };
}

/** Plain text as a page: an empty line starts a paragraph, and every other line end stays one. */
export const pageOfText = (text: string): PageDoc => ({
  type: 'doc',
  content: text
    .split(BETWEEN_PARAGRAPHS)
    .filter((part) => part !== '')
    .map(paragraphOf),
});

export type PolicyWords =
  { kind: 'page'; doc: PageDoc } | { kind: 'text'; text: string } | { kind: 'link'; url: string };

/** The same for two values that say the same, in whatever order their parts are named. */
function inOrder(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(inOrder);
  }
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const named = Object.entries(value).filter(([, part]) => part !== undefined);
  return Object.fromEntries(
    named.sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, part]) => [name, inOrder(part)]),
  );
}

const said = (words: PolicyWords): string =>
  JSON.stringify(
    inOrder(words.kind === 'text' ? { kind: 'page', doc: pageOfText(words.text) } : words),
  );

/** Whether people read the same. Plain text that is kept as a page from now on has not changed. */
export const isSamePolicy = (one: PolicyWords, other: PolicyWords): boolean =>
  said(one) === said(other);
