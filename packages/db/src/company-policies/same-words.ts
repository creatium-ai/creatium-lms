import { type StoredPageDoc } from '../schema/lesson-pages.js';
import { type PolicyContent } from './types.js';

const BETWEEN_PARAGRAPHS = /\n(?:[ \t]*\n)+/;

/** A page draws the spaces at the start of a line as nothing. These it keeps, so `a)` stays under `1.`. */
const withIndent = (line: string): string =>
  line.replace(/^[ \t]+(?=\S)/, (start) =>
    start.replaceAll('\t', '    ').replaceAll(' ', '\u00a0'),
  );

const paragraphOf = (text: string) => ({
  type: 'paragraph',
  content: text
    .split('\n')
    .flatMap((line, at) => [
      ...(at > 0 ? [{ type: 'hardBreak' }] : []),
      ...(line ? [{ type: 'text', text: withIndent(line) }] : []),
    ]),
});

/** Plain text as the page people read, as `pageOfText` of @open-lms/contracts. */
export const pageOfPolicyText = (text: string): StoredPageDoc => ({
  type: 'doc',
  content: text
    .split(BETWEEN_PARAGRAPHS)
    .filter((part) => part !== '')
    .map(paragraphOf),
});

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

const said = (words: PolicyContent): string =>
  JSON.stringify(
    inOrder(words.kind === 'text' ? { kind: 'page', doc: pageOfPolicyText(words.text) } : words),
  );

/**
 * Whether people read the same, as `isSamePolicy` of @open-lms/contracts; a test in the API compares
 * them. Plain text that is kept as a page from now on has not changed.
 */
export const isSamePolicyContent = (one: PolicyContent, other: PolicyContent): boolean =>
  said(one) === said(other);
