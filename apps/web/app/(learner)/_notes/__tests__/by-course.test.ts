import type { LearnerNote } from '@open-lms/contracts';
import { expect, it } from 'vitest';
import { byCourse, findNotes } from '../by-course';
import { withNote } from '../use-notes';

const note = (id: string, text: string, title: string | null, version = 1): LearnerNote => ({
  id,
  text,
  atSeconds: null,
  version,
  createdAt: '2026-12-31T10:00:00.000Z',
  updatedAt: '2026-12-31T10:00:00.000Z',
  course: title === null ? null : { id: title, title, isOpen: true },
  lesson: title === null ? null : { id: `${title}-1`, title: `${title} basics` },
});
const NOTES = [
  note('1', 'Open at nine', 'Café'),
  note('2', 'Lost words', null),
  note('3', 'Knead twice', 'Bread'),
  note('4', 'Milk first', 'Café'),
];

it('puts the notes together by course, and those without one last', () => {
  expect(byCourse(NOTES).map(({ course, notes }) => [course?.title, notes.length])).toEqual([
    ['Café', 2],
    ['Bread', 1],
    [undefined, 1],
  ]);
});

it('finds the words of a note, a course or a lesson, with or without accents', () => {
  const found = (query: string) => findNotes(NOTES, query).map(({ id }) => id);
  expect([found('cafe'), found(' KNEAD '), found('bread basics'), found('nothing')]).toEqual([
    ['1', '4'],
    ['3'],
    ['3'],
    [],
  ]);
  expect(found('')).toHaveLength(4);
});

it('never puts older words over newer ones', () => {
  const newer = withNote(NOTES, note('1', 'Open at ten', 'Café', 3));
  expect(withNote(newer, note('1', 'Open at nine', 'Café', 2))).toEqual(newer);
  expect(withNote(NOTES, note('9', 'New', 'Café')).at(-1)?.id).toBe('9');
});
