import { describe, expect, it } from 'vitest';
import { opensAfterIn, type LessonInOrder } from '../in-order.js';

/** One letter a lesson: `d` done, `s` started, `.` not touched. Each is called by its number. */
const STATES = { d: 'completed', s: 'in_progress', '.': 'not_started' } as const;
const lessons = (drawn: string): LessonInOrder[] =>
  [...drawn].map((letter, index) => ({
    id: String(index + 1),
    title: `Lesson ${index + 1}`,
    state: STATES[letter as keyof typeof STATES],
  }));

/** What each lesson waits for, by number. Those that open are left out. */
const waiting = (drawn: string) =>
  Object.fromEntries([...opensAfterIn(lessons(drawn))].map(([id, first]) => [id, first.id]));

describe('lessons that open in order', () => {
  it.each([
    ['the first opens, and each other after the one before it', '...', { 2: '1', 3: '2' }],
    ['a finished one opens the next', 'd..', { 3: '2' }],
    ['a started one does not', 's..', { 2: '1', 3: '2' }],
    ['a started or finished one stays open', '.sd.', { 4: '2' }],
    ['it names the last one left to do, not one that is done', '..d.', { 2: '1', 4: '2' }],
    ['all open once everything is done', 'ddd', {}],
    ['one added after the end opens', 'dd.', {}],
    ['one lesson alone is open', '.', {}],
    ['an empty course has nothing to open', '', {}],
  ])('%s', (_rule, drawn, expected) => {
    expect(waiting(drawn)).toEqual(expected);
  });

  it('gives the title of the one that comes first', () => {
    expect(opensAfterIn(lessons('..')).get('2')).toEqual({ id: '1', title: 'Lesson 1' });
  });

  it('always leaves something to open, however lessons were moved, added or taken out', () => {
    const letters = Object.keys(STATES);
    let drawings = [''];
    for (let length = 1; length <= 6; length += 1) {
      drawings = drawings.flatMap((drawn) => letters.map((letter) => drawn + letter));
      for (const drawn of drawings) {
        const waits = waiting(drawn);
        const firstToDo = [...drawn].findIndex((letter) => letter !== 'd') + 1;
        expect(waits[firstToDo], drawn).toBeUndefined();
      }
    }
  });
});
