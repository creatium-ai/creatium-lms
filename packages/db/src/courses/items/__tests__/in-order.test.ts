import { describe, expect, it } from 'vitest';
import type { ScormOrder } from '../../scorm/order.js';
import { waitingIn, opensAfterIn, type LessonInOrder } from '../in-order.js';

/** One letter a lesson: `d` done, `s` started, `.` not touched. Each is called by its number. */
const STATES = { d: 'completed', s: 'in_progress', '.': 'not_started' } as const;
const lessons = (drawn: string): LessonInOrder[] =>
  [...drawn].map((letter, index) => ({
    id: String(index + 1),
    title: `Lesson ${index + 1}`,
    optional: false,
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

describe('package conditions in a learner outline', () => {
  const choices = [{ id: 'A' }, { id: 'B' }, { id: 'C' }];
  function answer(rule: ScormOrder['rule'], status: string | null = null) {
    const items = ['A', 'B', 'C', 'D'].map((id) => ({
      id,
      title: id,
      optional: false,
      state: 'not_started' as const,
      upload: 'here',
      status: id === 'A' ? status : null,
      order: { identifier: id, ...(id === 'D' && { rule }) },
    }));
    return waitingIn(items, false).get('D');
  }
  it('offers both options for either, and counts the members of a set', () => {
    expect(answer({ minimum: 1, of: choices.slice(0, 2) })).toMatchObject({
      condition: expect.stringContaining(' or '),
      alternatives: ['A', 'B'],
    });
    expect(answer({ minimum: 1, of: choices }, 'passed')).toBeUndefined();
    expect(answer({ minimum: 2, of: choices }, 'completed')).toMatchObject({
      condition: expect.stringContaining('at least 2'),
      alternatives: ['B', 'C'],
    });
  });
  it('only offers a possible alternative after completion excludes one branch', () => {
    const rule = { minimum: 1, of: [{ not: { id: 'A' } }, { id: 'B' }] };
    expect(answer(rule, 'completed')).toMatchObject({ id: 'B', title: 'B', alternatives: ['B'] });
  });
  it('distinguishes a pass from completion and never recommends finishing a negated lesson', () => {
    expect(answer({ id: 'A', status: 'passed' }, 'completed')?.condition).toBe('you pass "A"');
    expect(answer({ not: { id: 'A' } }, 'passed')?.condition).toBe('You already completed "A"');
    expect(answer({ not: { id: 'A' } }, 'failed')).toBeUndefined();
  });
});

describe('package rules in a course that opens in order', () => {
  type State = LessonInOrder['state'];
  const lesson = (id: string, state: State = 'not_started', rule?: ScormOrder['rule']) => ({
    ...{ id, title: id, optional: false, state, upload: 'here', order: { identifier: id, rule } },
    status: state === 'completed' ? 'passed' : null,
  });
  const waits = (...all: ReturnType<typeof lesson>[]) =>
    Object.fromEntries([...waitingIn(all, true)].map(([id, first]) => [id, first.id]));
  const closed = lesson('Remedial', 'not_started', { not: { id: 'Pre' } });

  it('goes on past a lesson that is closed for good, one after the other', () => {
    const pre = lesson('Pre', 'completed');
    const shut = { Remedial: 'Pre' };
    expect(waits(pre, closed, lesson('Teach'), lesson('Exam'))).toEqual({ ...shut, Exam: 'Teach' });
    // Also for who started the last one before the order was kept.
    expect(waits(pre, closed, lesson('Teach'), lesson('Exam', 'in_progress'))).toEqual(shut);
    expect(waits(pre, closed, lesson('Teach', 'completed'), lesson('Exam'))).toEqual(shut);
  });
  it('names a lesson once when the course and the rule ask for the same one', () => {
    const conditionOf = (rule: ScormOrder['rule']) =>
      waitingIn([lesson('A'), lesson('B'), lesson('C', 'not_started', rule)], true).get('C');
    expect(conditionOf({ id: 'B' })).toMatchObject({
      condition: 'you pass or complete "B"',
      alternatives: ['B'],
    });
    expect(conditionOf({ id: 'B', status: 'passed' })?.condition).toBe('you pass "B"');
    expect(conditionOf({ id: 'B', status: 'failed' })?.condition).toMatch(/^you finish "B" and /);
    expect(conditionOf({ id: 'A' })).toMatchObject({
      condition: 'you finish "B" and you pass or complete "A"',
      alternatives: ['B', 'A'],
    });
  });
  it('waives a removed lesson alike in both ways to write one rule', () => {
    const [a, b] = [{ id: 'A' }, { id: 'B' }];
    const both = [
      [{ not: { minimum: 2, of: [a, b] } }, { minimum: 1, of: [{ not: a }, { not: b }] }],
      [{ not: { minimum: 1, of: [a, b] } }, { minimum: 2, of: [{ not: a }, { not: b }] }],
    ];
    const isOpen = (rule: ScormOrder['rule'], state: State) =>
      !waitingIn([lesson('B', state), lesson('C', 'not_started', rule)], false).has('C');
    // Without A, "not both" asks for nothing any more. "Neither" still asks that B is not done.
    expect(both[0].map((rule) => isOpen(rule, 'completed'))).toEqual([true, true]);
    expect(both[1].map((rule) => isOpen(rule, 'completed'))).toEqual([false, false]);
    expect(both[1].map((rule) => isOpen(rule, 'not_started'))).toEqual([true, true]);
  });
});
