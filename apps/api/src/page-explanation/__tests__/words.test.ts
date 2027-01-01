import { expect, it } from 'vitest';
import { type PageDoc } from '@open-lms/contracts';
import { MAX_PART_LENGTH } from '../../lesson-pages/markdown/part.js';
import { textToExplain } from '../explain.js';
import { wordsOf } from '../words.js';

const PICTURE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const SECRET = 'https://files.example.org/plan?key=abc';
const text = (words: string, href?: string) => ({
  type: 'text',
  text: words,
  ...(href && { marks: [{ type: 'link', attrs: { href } }] }),
});
const line = (...content: object[]) => ({ type: 'paragraph', content });
const page = (...content: object[]) => ({ type: 'doc', content }) as unknown as PageDoc;

it('has the words of a page, and no address or id', () => {
  const words = wordsOf(
    page(
      { type: 'heading', attrs: { level: 2 }, content: [text('Water')] },
      line(text('Read '), text('the plan', SECRET), { type: 'hardBreak' }, text(`or ${SECRET}`)),
      { type: 'bulletList', content: [{ type: 'listItem', content: [line(text('Ice'))] }] },
      { type: 'image', attrs: { pictureId: PICTURE, alt: 'A frozen lake' } },
      { type: 'video', attrs: { url: SECRET } },
    ),
  );
  expect(words).toBe('Water\n\nRead the plan or\n\nIce\n\nA frozen lake');
});

it('takes a page whole or not at all', () => {
  const long = line(text('word '.repeat(MAX_PART_LENGTH / 5 + 1)));
  const some = line(text('A few words of it. '.repeat(20)));
  expect(textToExplain(page(some))).toContain('A few words');
  expect(textToExplain(page(some, long))).toBeUndefined();
  expect(textToExplain(page(line(text('Short.'))))).toBeUndefined();
});
