import { describe, expect, it } from 'vitest';
import { attemptProgress, COURSE_ID } from '../../../../test/learning';
import { changed, ITEMS, only, outline } from '../../../../test/outline';
import { toCourse } from '../from-outline';
import { nextItemOf, progressOf } from '../model';

describe('a course of the API on the course screen', () => {
  it('keeps the modules, says what each item is, and links to its page', () => {
    const { modules, summary } = toCourse(outline(), 'About selling.');
    expect(summary).toBe('About selling.');
    expect(modules.map(({ title, items }) => [title, items.length])).toEqual([
      ['The basics', 2],
      ['Practice', 2],
    ]);
    expect(modules[0]?.items[1]).toEqual({
      id: ITEMS.objections,
      title: 'Price objections',
      kind: 'Video · 12 min',
      done: false,
      started: false,
      progress: 0,
      left: '12 min',
      href: `/courses/${COURSE_ID}/items/${ITEMS.objections}`,
    });
  });

  it('says how much of an item is left once it was begun, and only where it has a length', () => {
    const attempt = attemptProgress({ progress: 0.7 });
    const begun = changed(outline(), (item) =>
      item.id === ITEMS.objections ? { ...item, state: 'in_progress', attempt } : item,
    );
    const items = toCourse(begun, null).modules.flatMap((module) => module.items);
    expect(items.find(({ id }) => id === ITEMS.objections)?.left).toBe('4 min left');
    expect(items.find(({ id }) => id === ITEMS.game)?.left).toBeUndefined();
  });

  it('says how long all of it takes only when every item has a length', () => {
    expect(toCourse(outline(), null).duration).toBeNull();
    const timed = changed(outline(), (item) => ({ ...item, durationSeconds: 900 }));
    expect(toCourse(timed, null).duration).toBe('1 h');
  });

  it('keeps what the learner can do after it', () => {
    const objectives = ['Open a call well', 'Agree on the next step'];
    expect(toCourse(outline({ objectives }), null).objectives).toEqual(objectives);
  });

  it('keeps the day it is due', () => {
    const dueAt = '2027-01-08T23:59:59.000Z';
    expect(toCourse(outline({ dueAt }), null).due).toBe(dueAt);
    expect(toCourse(outline({ dueAt: null }), null).due).toBeNull();
  });

  it('locks nothing: items open in any order', () => {
    const waits = toCourse(outline(), null).modules.map(({ opensAfter }) => opensAfter);
    expect(waits).toEqual([null, null]);
  });

  it('shows the progress the server counts, not one of its own', () => {
    const half = outline({ attempt: attemptProgress({ progress: 0.5 }) });
    expect(progressOf(toCourse(half, null))).toEqual({ done: 1, total: 4, percent: 50 });
  });

  it('is not all of it while the server has not completed it', () => {
    const full = outline({ attempt: attemptProgress({ progress: 1 }) });
    expect(toCourse(full, null).percent).toBe(99);
  });

  it('stays finished when a lesson is added, and counts it in how far the learner is', () => {
    const finished = { state: 'completed', completedAt: '2026-12-08T09:00:00.000Z' } as const;
    const percentAt = (completed: number) =>
      toCourse(outline({ ...finished, itemCounts: { total: 4, completed } }), null);
    expect(percentAt(4)).toMatchObject({ percent: 100, finishedOn: finished.completedAt });
    expect(percentAt(3)).toMatchObject({ percent: 75, finishedOn: finished.completedAt });
  });

  it('is all of it once somebody marked it as completed, whatever was not opened', () => {
    const finishedOn = '2026-12-08T09:00:00.000Z';
    const marked = { state: 'completed', completedByHand: true, completedAt: finishedOn } as const;
    const itemCounts = { total: 4, completed: 1 };
    expect(toCourse(outline({ ...marked, itemCounts }), null)).toMatchObject({
      percent: 100,
      finishedOn,
      marked: true,
    });
  });

  it('has the day somebody marked, not the date of the time that was kept for it', () => {
    const marked = { completedAt: '2026-12-25T20:00:00.000Z', completedDay: '2026-12-26' };
    const course = toCourse(outline({ ...marked, state: 'completed' }), null);
    expect(course.finishedOn).toBe('2026-12-26');
  });

  it('carries on with an item already begun before one that is not', () => {
    const begun = changed(outline(), (item) =>
      item.id === ITEMS.game ? { ...item, state: 'in_progress' } : item,
    );
    expect(nextItemOf(toCourse(outline(), null))?.id).toBe(ITEMS.objections);
    expect(nextItemOf(toCourse(begun, null))?.id).toBe(ITEMS.game);
  });

  it('leaves out a module that holds nothing yet', () => {
    const { modules } = toCourse(only(ITEMS.welcome), null);
    expect(modules.map(({ title }) => title)).toEqual(['The basics']);
  });

  it('numbers untitled modules in the order shown and keeps a name the author gave', () => {
    const source = outline();
    const [first, second] = source.modules;
    source.modules = [
      { ...first!, id: 'empty', items: [] },
      { ...first!, title: 'Untitled' },
      { ...second!, title: 'Untitled' },
    ];
    expect(toCourse(source, null).modules.map(({ title }) => title)).toEqual([
      'Module 1',
      'Module 2',
    ]);
    source.modules[1]!.title = 'Untitled works';
    expect(toCourse(source, null).modules[0]?.title).toBe('Untitled works');
  });
});
