import {
  type DraftPageBody,
  type PageBlock,
  type PageDoc,
  PageDocInput,
} from '@open-lms/contracts';
import { ApiError } from '../errors.js';
import { type PageReading } from '../lesson-pages/from-markdown/page.js';
import { pageBlocks } from '../lesson-pages/markdown/blocks.js';
import { toNode } from '../lesson-pages/markdown/nodes.js';
import { partOf } from '../lesson-pages/markdown/part.js';
import { doesNotFit, REFUSALS } from './refusals.js';

/** Reads Markdown in place of these blocks, or says what does not fit. */
export type ReadPage = (markdown: string, old: readonly unknown[]) => PageReading;

type Part = Pick<DraftPageBody, 'from' | 'nextBlock' | 'markdown'>;

const PARTS =
  'Change one part at a time: send from and nextBlock as get_lesson_page answered them for the part you changed';
const KEEP_PICTURES = 'Keep every picture in this part exactly as get_lesson_page showed it';

/** A picture can appear more than once, even with the same description. */
function pictureCounts(blocks: readonly unknown[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const block of blocks) {
    const { type, attrs } = toNode(block);
    if (type === 'image' && typeof attrs.pictureId === 'string') {
      const key = JSON.stringify([attrs.pictureId.toLowerCase(), attrs.alt]);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

function blocksOf(markdown: string, old: readonly unknown[], read: ReadPage): PageBlock[] {
  const reading = read(markdown, old);
  if (!reading.ok) {
    throw doesNotFit(reading.problems);
  }
  return reading.blocks;
}

/** The contract has the last word on the whole page: what is over a limit, and what is not known. */
function checked(content: readonly unknown[]): PageDoc {
  const doc = PageDocInput.safeParse({ type: 'doc', content });
  if (doc.success) {
    return doc.data;
  }
  const limits = doc.error.issues.filter(({ path }) => path.length === 0);
  if (limits.length === 0) {
    throw REFUSALS.onlyThere();
  }
  throw doesNotFit(limits.map(({ message }) => message));
}

export const docOf = (markdown: string, read: ReadPage): PageDoc =>
  checked(blocksOf(markdown, [], read));

/**
 * The page with one part written anew. Only a part as it was read is taken: with another end, the
 * blocks after it would be lost or stand there twice.
 */
export function docWithPart(
  { content }: { content: readonly unknown[] },
  { from, nextBlock, markdown }: Part,
  read: ReadPage,
): PageDoc {
  const known = from === 0 || from < content.length;
  if (!known || partOf(pageBlocks({ content }), from).nextBlock !== nextBlock) {
    throw new ApiError('validation_failed', PARTS, [
      { path: 'nextBlock', message: 'Not where this part ended' },
    ]);
  }
  const end = nextBlock ?? content.length;
  const old = content.slice(from, end);
  const written = blocksOf(markdown, old, read);
  const kept = pictureCounts(written);
  for (const [picture, count] of pictureCounts(old)) {
    if ((kept.get(picture) ?? 0) < count) {
      throw doesNotFit([KEEP_PICTURES]);
    }
  }
  return checked([...content.slice(0, from), ...written, ...content.slice(end)]);
}
