import { describe, expect, it } from 'vitest';
import {
  bookDoc,
  canEnd,
  chaptersOf,
  hasRoutes,
  MAX_CHOICE_LENGTH,
  MAX_CHOICES,
  PageDoc,
  PageDocInput,
  reachedFrom,
  withoutChapters,
  type Chapter,
  type ChapterChoice,
} from '../page.js';

const to = (id: string): ChapterChoice => ({ label: `Go to ${id}`, to: id });
const chapter = (id: string, ...choices: ChapterChoice[]): Chapter => ({
  id,
  level: 1,
  title: id,
  content: [],
  ...(choices.length > 0 && { choices }),
});
/** Two routes to one ending, and a chapter that no choice leads to. */
const forked = [
  chapter('start', to('call'), to('visit')),
  chapter('call', to('end')),
  chapter('visit', to('end'), to('start')),
  chapter('end'),
  chapter('lonely'),
];
const ids = (chapters: readonly Chapter[]) => chapters.map(({ id }) => id);

describe('the choices of a book', () => {
  it('are kept with their chapters', () => {
    const doc = PageDoc.parse(PageDocInput.parse(bookDoc(forked)));
    expect(chaptersOf(doc)).toEqual(forked);
    expect(doc.book?.chapters[3]).not.toHaveProperty('choices');
  });

  it.each<[string, ChapterChoice[]]>([
    ['a chapter that is not there', [to('gone')]],
    ['its own chapter', [to('start')]],
    ['no words', [{ label: '  ', to: 'end' }]],
    ['too many words', [{ label: 'x'.repeat(MAX_CHOICE_LENGTH + 1), to: 'end' }]],
    ['too many choices', Array.from({ length: MAX_CHOICES + 1 }, () => to('end'))],
  ])('are refused with %s, on both reads and writes', (_, choices) => {
    const doc = bookDoc([chapter('start', ...choices), chapter('end')]);
    expect(PageDocInput.safeParse(doc).success).toBe(false);
    expect(PageDoc.safeParse(doc).success).toBe(false);
  });

  it('make it a branching page', () => {
    expect(hasRoutes(forked)).toBe(true);
    expect(hasRoutes([chapter('start'), chapter('end')])).toBe(false);
  });

  it('say what can be reached, also where they go in a circle', () => {
    expect(ids(reachedFrom(forked, 'start'))).toEqual(['start', 'call', 'visit', 'end']);
    expect(ids(reachedFrom(forked, 'call'))).toEqual(['call', 'end']);
    expect(canEnd(forked, 'visit')).toBe(true);
    const circle = [chapter('a', to('b')), chapter('b', to('a')), chapter('c')];
    expect(canEnd(circle, 'a')).toBe(false);
  });

  it('go away with the chapter they led to', () => {
    const left = withoutChapters(forked, [forked[3]]);
    expect(left).toEqual([
      forked[0],
      chapter('call'),
      chapter('visit', to('start')),
      chapter('lonely'),
    ]);
    expect(PageDocInput.safeParse(bookDoc(left)).success).toBe(true);
  });
});
