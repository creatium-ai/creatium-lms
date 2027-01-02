import { describe, expect, it } from 'vitest';
import type { OpeningCondition } from '../../items/opens-when.js';
import { hasCircle, namesUnknown, withoutLesson, type WaitingModules } from '../circle.js';

const when = (...conditions: OpeningCondition[]) => ({
  opensWhen: { match: 'any' as const, conditions },
});
const lesson = (id: string) => ({ lesson: id });
const part = (id: string) => ({ module: id });

/** Two modules: `one` with lessons a and b, `two` with c, and an optional d. */
const course = (waits: Record<string, ReturnType<typeof when>>): WaitingModules => [
  {
    id: 'one',
    ...waits.one,
    items: [
      { id: 'a', ...waits.a },
      { id: 'b', ...waits.b },
    ],
  },
  {
    id: 'two',
    ...waits.two,
    items: [
      { id: 'c', ...waits.c },
      { id: 'd', optional: true, ...waits.d },
    ],
  },
];

describe('waiting in a circle', () => {
  it.each([
    ['nothing waits', {}],
    ['a chain', { b: when(lesson('a')), c: when(lesson('b')) }],
    ['a module after the one before', { two: when(part('one')) }],
    ['a lesson after another module', { a: when(part('two')) }],
    [
      'two that wait for the same',
      { b: when(lesson('a')), c: when(lesson('a')), d: when(lesson('a')) },
    ],
    ['an optional lesson after its own module', { d: when(part('two')) }],
    ['one that was taken out', { a: when(lesson('gone')) }],
  ])('is not %s', (_, waits) => {
    expect(hasCircle(course(waits))).toBe(false);
  });

  it.each([
    ['a lesson for itself', { a: when(lesson('a')) }],
    ['a score in itself', { a: when({ lesson: 'a', percent: 80 }) }],
    ['two for each other', { a: when(lesson('b')), b: when(lesson('a')) }],
    ['three in a row', { a: when(lesson('b')), b: when(lesson('c')), c: when(lesson('a')) }],
    ['a lesson for its own module', { c: when(part('two')) }],
    ['a module for its own lesson', { one: when(lesson('a')) }],
    ['two modules', { one: when(part('two')), two: when(part('one')) }],
    ['a module, over a lesson in another', { two: when(part('one')), b: when(lesson('c')) }],
    ['one of several', { a: when(lesson('c'), lesson('b')), b: when(lesson('a')) }],
  ])('is %s', (_, waits) => {
    expect(hasCircle(course(waits))).toBe(true);
  });

  it('counts a module without lessons, as one can be added to it', () => {
    const empty = [
      { id: 'one', ...when(lesson('c')), items: [] },
      { id: 'two', items: [{ id: 'c', ...when(part('one')) }] },
    ];
    expect(hasCircle(empty)).toBe(true);
  });

  it('keeps a module and its lesson apart that have one id', () => {
    const divided = [
      { id: 'same', items: [{ id: 'same' }] },
      { id: 'two', ...when(lesson('same')), items: [{ id: 'c', ...when(part('same')) }] },
    ];
    expect(hasCircle(divided)).toBe(false);
  });
});

it('knows a name that was never in the course from one that was taken out since', () => {
  const now = course({ a: when(lesson('x')) });
  expect(namesUnknown(now, course({}))).toBe(true);
  expect(namesUnknown(now, course({ a: when(lesson('x')) }))).toBe(false);
  expect(namesUnknown(course({ a: when(part('two')) }), course({}))).toBe(false);
  // The id of a lesson is not that of a module.
  expect(namesUnknown(course({ a: when(part('c')) }), course({}))).toBe(true);
});

it('lets go of one lesson, and of a condition that names nothing else', () => {
  const both = when(lesson('a'), part('a')).opensWhen;
  expect(withoutLesson(both, 'a')).toEqual({ match: 'any', conditions: [part('a')] });
  expect(withoutLesson(when(lesson('a')).opensWhen, 'a')).toBeNull();
  expect(withoutLesson(null, 'a')).toBeNull();
});
