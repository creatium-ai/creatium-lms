import { toNode } from '../lesson-pages/markdown/nodes.js';

const ADDRESS = /\b(?:https?:\/\/|www\.)\S+/gi;
const LINES: readonly string[] = ['paragraph', 'heading'];

/** The words of one block, line by line, and what its pictures show. */
function linesOf(value: unknown): string[] {
  const { type, attrs, content } = toNode(value);
  if (type === 'image') {
    return typeof attrs.alt === 'string' ? [attrs.alt] : [];
  }
  return LINES.includes(type)
    ? [content.map(toNode).reduce((line, part) => line + (part.text || ' '), '')]
    : content.flatMap(linesOf);
}

/** What a page says, in words alone: no address of a link or a video, and no id of a picture. */
export const wordsOf = (page: unknown): string =>
  linesOf(page)
    .map((line) => line.replace(ADDRESS, '').trim())
    .filter((line) => line !== '')
    .join('\n\n');
