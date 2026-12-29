/**
 * One part of a page as it is kept, read without trusting its shape: a page saved by a newer
 * version can hold kinds this one does not know, and the answer has to say so, not fail.
 */
export interface PageNode {
  type: string;
  text: string;
  attrs: Record<string, unknown>;
  content: unknown[];
  marks: unknown[];
}

const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

export function toNode(value: unknown): PageNode {
  const { type, text, attrs, content, marks } = recordOf(value);
  return {
    type: textOf(type),
    text: textOf(text),
    attrs: recordOf(attrs),
    content: listOf(content),
    marks: listOf(marks),
  };
}

// A kind is a name from the database: only plain letters of it reach an assistant.
const KIND = /^[a-z][a-z0-9]{0,39}$/i;

function named(kind: string): string {
  const words = KIND.test(kind)
    ? kind.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
    : 'block';
  return `${/^[aeiou]/.test(words) ? 'an' : 'a'} ${words}`;
}

/** What stands in the Markdown where the page has something that cannot be written in it. */
export const noteFor = (kind: string, why = 'not shown here'): string =>
  `[${named(kind)}: ${why}, kept as it is]`;

/** A note for each thing set on a node that is not one of `known`, such as a color. */
export const notesOnOthers = ({ attrs }: PageNode, known: readonly string[]): string =>
  Object.entries(attrs)
    .filter(([name, value]) => value !== null && value !== undefined && !known.includes(name))
    .map(([name]) => noteFor(name))
    .join('');
