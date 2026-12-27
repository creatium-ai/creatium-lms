import { type PageBlock } from '@open-lms/contracts';
import { pageFromMarkdown } from '../page.js';

/** The blocks of a text that has to fit. */
export function blocksOf(markdown: string, old: readonly unknown[] = []): PageBlock[] {
  const read = pageFromMarkdown(markdown, old);
  if (!read.ok) {
    throw new Error(read.problems.join('\n'));
  }
  return read.blocks;
}

/** What is said about a text that must not fit. */
export function problemsOf(markdown: string, old: readonly unknown[] = []): string[] {
  const read = pageFromMarkdown(markdown, old);
  if (read.ok) {
    throw new Error(`It fits: ${JSON.stringify(read.blocks)}`);
  }
  return read.problems;
}
