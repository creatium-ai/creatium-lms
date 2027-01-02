import { z } from 'zod';
import { ChapterChoices, type ChapterChoice } from './book-routes.js';
import type { PageBlock } from './page-blocks.js';
import type { PageDoc } from './page.js';

export const MAX_CHAPTERS = 100;
export const MAX_CHAPTER_TITLE = 200;

// Local to a book and portable. Course files must not contain server UUIDs.
const ChapterId = z.string().regex(/^[a-z0-9]{1,32}$/);

// Keep titles and bodies in the same order that search and exports already read.
export const Book = z.strictObject({
  version: z.literal(1),
  chapters: z
    .array(
      z.strictObject({
        id: ChapterId,
        level: z.literal([1, 2]),
        at: z.int().nonnegative(),
        choices: ChapterChoices.optional(),
      }),
    )
    .min(1)
    .max(MAX_CHAPTERS),
});
export type Book = z.infer<typeof Book>;
export interface Chapter {
  id: string;
  level: 1 | 2;
  title: string;
  content: PageBlock[];
  /** Where the reader can go from here. Without any in the book, it is read in its order. */
  choices?: ChapterChoice[] | undefined;
}
function titleAt(block?: PageBlock): string {
  if (block?.type !== 'heading' || block.content?.length !== 1) {
    return '';
  }
  const [line] = block.content;
  return line.type === 'text' && !line.marks ? line.text : '';
}
function isTitle(block: PageBlock, level: number): boolean {
  const title = titleAt(block);
  return (
    block?.type === 'heading' &&
    block.attrs.level === level + 1 &&
    title.length <= MAX_CHAPTER_TITLE &&
    /\S/.test(title) &&
    !/[\r\n]/.test(title)
  );
}
export function validBook({ book, content }: PageDoc): boolean {
  if (!book) {
    return true;
  }
  const { chapters } = book;
  const ids = new Set(chapters.map(({ id }) => id));
  if (ids.size !== chapters.length || chapters[0]?.level !== 1 || chapters[0]?.at !== 0) {
    return false;
  }
  return chapters.every(
    ({ at, level }, i) => at > (chapters[i - 1]?.at ?? -1) && isTitle(content[at], level),
  );
}
export function chaptersOf({ book, content }: PageDoc): Chapter[] {
  return (
    book?.chapters.map(({ at, id, level, choices }, i) => ({
      id,
      level,
      ...(choices && { choices }),
      title: titleAt(content[at]),
      content: content.slice(at + 1, book.chapters[i + 1]?.at),
    })) ?? []
  );
}
export function bookDoc(entries: readonly Chapter[]): PageDoc {
  const content: PageBlock[] = [];
  const chapters = entries.map(({ id, title, level, content: body, choices }) => {
    const at = content.length;
    content.push(
      {
        type: 'heading',
        attrs: { level: level === 1 ? 2 : 3 },
        content: [{ type: 'text', text: title }],
      },
      ...body,
    );
    return { id, level, at, ...(choices && { choices }) };
  });
  return { type: 'doc', content, book: { version: 1, chapters } };
}
export function numbered(entries: readonly Chapter[]) {
  let main = 0;
  let sub = 0;
  return entries.map((entry) => {
    if (entry.level === 1) {
      main += 1;
      sub = 0;
    }
    const number = entry.level === 1 ? String(main) : main + '.' + String(++sub);
    return { ...entry, number };
  });
}
