import {
  type PageBlock,
  type PageInline,
  type PageList,
  type PageMark,
  type PageParagraph,
} from '@open-lms/contracts';
import { type Node } from '../../../website-brand/elements.js';

type Line = PageParagraph | PageList;

/** The words between two breaks, with white space as a browser shows it. */
export class Words {
  private parts: PageInline[] = [];
  private endsInSpace = true;
  /** Those of the last words. */
  private marks?: PageMark[];

  add(given: string, marks: PageMark[]): void {
    // Neither a NUL nor half a character can be kept.
    const spaced = given.replace(/[\0\p{Cs}]/gu, '').replace(/[ \t\r\n\f]+/g, ' ');
    const text = this.endsInSpace ? spaced.replace(/^ /, '') : spaced;
    if (!text) {
      return;
    }
    const last = this.parts.at(-1);
    if (last?.type === 'text' && this.marks === marks) {
      last.text += text;
    } else {
      this.parts.push({ type: 'text', text, ...(marks.length > 0 && { marks }) });
    }
    this.marks = marks;
    this.endsInSpace = text.endsWith(' ');
  }

  break(): void {
    this.parts.push({ type: 'hardBreak' });
    this.endsInSpace = true;
  }

  /** All since the last time, without what cannot be seen at its ends. */
  take(): PageInline[] {
    const parts = this.parts;
    this.parts = [];
    this.endsInSpace = true;
    while (parts.length > 0 && !isSeen(parts[parts.length - 1])) {
      parts.pop();
    }
    return parts.slice(Math.max(0, parts.findIndex(isSeen)));
  }
}

const isSeen = (part: PageInline): boolean => part.type === 'text' && /\S/.test(part.text);

export const paragraph = (content: PageInline[]): PageParagraph => ({ type: 'paragraph', content });

const isList = (block: PageBlock): block is PageList =>
  block.type === 'bulletList' || block.type === 'orderedList' || block.type === 'taskList';

/** The lines in a block that holds some, without the lists and quotes they are in. */
export function paragraphsIn(block: PageBlock): PageParagraph[] {
  if (block.type === 'paragraph') {
    return [block];
  }
  if (block.type === 'heading') {
    return [paragraph(block.content ?? [])];
  }
  if (block.type === 'blockquote') {
    return block.content;
  }
  return isList(block) ? block.content.flatMap(({ content }) => content.flatMap(paragraphsIn)) : [];
}

/** All words in an element, as they are typed. The tree of a page is never deep. */
function typedIn(node: Node): string {
  if ('childNodes' in node) {
    return node.childNodes.map(typedIn).join('');
  }
  return 'value' in node ? node.value : '';
}

/** Code and the like, where each space and each line counts. */
export function asTyped(element: Node): PageParagraph[] {
  const words = new Words();
  for (const line of typedIn(element).split(/\r\n|[\r\n]/)) {
    const indent = /^[ \t]*/.exec(line)?.[0].replace(/\t/g, '  ') ?? '';
    words.add('\u00a0'.repeat(indent.length) + line.trimStart(), [{ type: 'code' }]);
    words.break();
  }
  const content = words.take();
  return content.length > 0 ? [paragraph(content)] : [];
}

/** What a list item can hold, and what has to come after the list: nothing is lost. */
export function forItem(blocks: readonly PageBlock[]): { lines: Line[]; after: PageBlock[] } {
  const lines: Line[] = [];
  const after: PageBlock[] = [];
  for (const block of blocks) {
    const own = isList(block) ? [block] : paragraphsIn(block);
    lines.push(...own);
    if (own.length === 0) {
      after.push(block);
    }
  }
  return { lines, after };
}

/** What a cell, a quote or a heading can hold, and what has to come after it. */
export function forBox(blocks: readonly PageBlock[]): {
  lines: PageParagraph[];
  after: PageBlock[];
} {
  const { lines, after } = forItem(blocks);
  return { lines: lines.flatMap(paragraphsIn), after };
}

/** The words of blocks, one text for each line. */
export const textsOf = (blocks: readonly PageBlock[]): string[] =>
  blocks
    .flatMap(paragraphsIn)
    .map(({ content = [] }) =>
      content.map((part) => (part.type === 'text' ? part.text : ' ')).join(''),
    );
