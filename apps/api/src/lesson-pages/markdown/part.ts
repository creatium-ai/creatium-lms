import { noteFor } from './nodes.js';

/**
 * How much of a page one answer holds. Assistants cut a long answer off without a word, so ours
 * stays well under what they take and says itself where it stopped.
 */
export const MAX_PART_LENGTH = 100_000;
const BETWEEN = '\n\n';

export interface PagePart {
  markdown: string;
  /** Where the next part starts. Null when this one ends the page. */
  nextBlock: number | null;
}

/** As many whole blocks as fit, from the block `from` on. */
export function partOf(blocks: readonly string[], from: number): PagePart {
  let markdown = '';
  for (let at = from; at < blocks.length; at += 1) {
    const block =
      blocks[at].length > MAX_PART_LENGTH ? noteFor('block', 'too long to show here') : blocks[at];
    const longer = at === from ? block : markdown + BETWEEN + block;
    if (longer.length > MAX_PART_LENGTH) {
      return { markdown, nextBlock: at };
    }
    markdown = longer;
  }
  return { markdown, nextBlock: null };
}
