import { expect, it } from 'vitest';
import {
  bookDoc,
  chaptersOf,
  numbered,
  PageDoc,
  PageDocInput,
  pagePictures,
  type Chapter,
  type PageBlock,
} from '../page.js';

const chapter = (level: 1 | 2 = 1): Chapter => ({
  id: crypto.randomUUID().replaceAll('-', ''),
  level,
  title: 'First',
  content: [],
});
const one = chapter();
const sub = chapter(2);
const pic = crypto.randomUUID();
const image: PageBlock = { type: 'image', attrs: { pictureId: pic, alt: 'Tree' } };
const book = bookDoc([one, { ...sub, content: [image] }, chapter()]);
it('keeps titles, pictures and stable addresses in reading order', () => {
  const read = PageDoc.parse(PageDocInput.parse(book));
  expect(bookDoc(chaptersOf(read))).toEqual(book);
  expect(numbered(chaptersOf(read)).map((entry) => entry.number)).toEqual(['1', '1.1', '2']);
  expect(pagePictures(read)).toEqual([pic]);
});
it('rejects broken indexes and package blocks on both reads and writes', () => {
  for (const doc of [
    bookDoc([]),
    bookDoc([sub]),
    bookDoc([{ ...one, id: crypto.randomUUID() }]),
    bookDoc([one, one]),
    bookDoc([{ ...one, title: ' ' }]),
    bookDoc([{ ...one, title: 'a'.repeat(201) }]),
    bookDoc(Array.from({ length: 101 }, () => chapter())),
    bookDoc([{ ...one, content: [{ type: 'package' }] }]),
    { ...book, book: { ...book.book, version: 2 } },
    ...[0, 2, 99].map((at) => ({
      ...book,
      book: { version: 1, chapters: [{ ...book.book?.chapters[0] }, { id: sub.id, level: 2, at }] },
    })),
  ]) {
    expect(PageDoc.safeParse(doc).success).toBe(false);
    expect(PageDocInput.safeParse(doc).success).toBe(false);
  }
});
const url = 'https://example.org/';
it.each<[PageBlock, number]>([
  [image, 50],
  [{ type: 'embed', attrs: { url, title: 'Map' } }, 10],
  [{ type: 'video', attrs: { url } }, 20],
])('shares the limit across chapters for %j', (block, max) => {
  const first = { ...one, content: Array.from({ length: max }, () => block) };
  expect(PageDocInput.safeParse(bookDoc([first])).success).toBe(true);
  expect(PageDocInput.safeParse(bookDoc([first, { ...sub, content: [block] }])).success).toBe(
    false,
  );
});
it('counts titles and the index toward the request budget', () => {
  const content: PageBlock[] = [
    { type: 'paragraph', content: [{ type: 'text', text: 'x'.repeat(100000) }] },
  ];
  expect(
    PageDocInput.safeParse(
      bookDoc([
        { ...one, content },
        { ...sub, content },
      ]),
    ).success,
  ).toBe(false);
});
