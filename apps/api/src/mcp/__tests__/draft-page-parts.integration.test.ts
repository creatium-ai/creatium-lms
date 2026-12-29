import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_PAGE_LENGTH, type PageBlock, PageDocInput } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { openDraftWorld, type Assistant, type DraftWorld } from './draft-world.js';

let w: DraftWorld;
let author: Assistant;
beforeAll(async () => {
  w = await openDraftWorld();
  author = await w.assistantOf();
});
afterAll(() => w.close());

const { lessonPages } = schema;

const words = (text: string): PageBlock => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
/** What Markdown has no sign for, or shows as a note: reading these again could change them. */
const STYLED: PageBlock[] = [
  { ...words('Centered'), attrs: { align: 'center' } } as PageBlock,
  { type: 'paragraph', content: [{ type: 'text', text: 'Under', marks: [{ type: 'underline' }] }] },
  { type: 'paragraph', content: [{ type: 'math', attrs: { tex: 'x^2' } }] },
];
const LONG = 'x'.repeat(90_000);

/** A draft with a page that is read in two parts. */
async function draftWithPage(content: readonly PageBlock[]) {
  const { courseId, pageId } = await w.draft();
  const doc = PageDocInput.parse({ type: 'doc', content });
  await w.db.update(lessonPages).set({ doc }).where(eq(lessonPages.id, pageId));
  const first = await author.call('get_lesson_page', { pageId });
  const rest = { pageId, from: first.body.nextBlock };
  const second = await author.call('get_lesson_page', rest);
  expect(second.body).toMatchObject({ nextBlock: null });
  return { courseId, pageId, cut: Number(first.body.nextBlock) };
}

const kept = async (pageId: string) => {
  const [page] = await w.db.select().from(lessonPages).where(eq(lessonPages.id, pageId));
  return { content: (page.doc as { content: PageBlock[] }).content, revision: page.revision };
};

describe('a part of a page that an assistant writes anew', () => {
  it('refuses to drop a picture from a draft and leaves its revision and stored page alone', async () => {
    const { courseId, pageId } = await w.draft();
    const before = await kept(pageId);
    const { failed, body } = await author.call('update_page_lesson', {
      courseId,
      pageId,
      pageRevision: before.revision,
      from: 0,
      nextBlock: null,
      markdown: 'No picture',
    });
    expect(failed).toBe(true);
    expect(body.error).toMatchObject({
      code: 'validation_failed',
      details: [{ path: 'markdown', message: expect.stringMatching(/keep.*picture/i) }],
    });
    expect(await kept(pageId)).toEqual(before);
  });

  it('leaves each block before it exactly as it was', async () => {
    const content = [...STYLED, words(LONG), words(LONG)];
    const { courseId, pageId, cut } = await draftWithPage(content);
    const part = { courseId, pageId, pageRevision: 1, from: cut, nextBlock: null };
    const { failed } = await author.call('update_page_lesson', { ...part, markdown: 'The end' });
    expect(failed).toBe(false);
    expect(await kept(pageId)).toEqual({
      content: [...content.slice(0, cut), words('The end')],
      revision: 2,
    });
  });

  it('leaves each block after it exactly as it was', async () => {
    const content = [words(LONG), words(LONG), ...STYLED];
    const { courseId, pageId, cut } = await draftWithPage(content);
    const part = { courseId, pageId, pageRevision: 1, from: 0, nextBlock: cut };
    const { failed } = await author.call('update_page_lesson', { ...part, markdown: 'The start' });
    expect(failed).toBe(false);
    expect(await kept(pageId)).toEqual({
      content: [words('The start'), ...content.slice(cut)],
      revision: 2,
    });
  });

  it('is refused when it fits alone but makes the whole page too long, and nothing is saved', async () => {
    const { courseId, pageId, cut } = await draftWithPage([words(LONG), words(LONG)]);
    const before = await kept(pageId);
    const markdown = 'y'.repeat(MAX_PAGE_LENGTH - 80_000);
    expect(PageDocInput.safeParse({ type: 'doc', content: [words(markdown)] }).success).toBe(true);
    const part = { courseId, pageId, pageRevision: 1, from: 0, nextBlock: cut };
    const { failed, body } = await author.call('update_page_lesson', { ...part, markdown });
    expect(failed).toBe(true);
    expect(body.error).toMatchObject({ code: 'validation_failed' });
    expect(body.error?.details).toEqual([
      { path: 'markdown', message: expect.stringMatching(/long/) },
    ]);
    expect(await kept(pageId)).toEqual(before);
  });
});
