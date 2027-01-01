import { describe, expect, it } from 'vitest';
import {
  DAY_CASES,
  dayCase,
  isGone,
  ORDER_CASES,
  type OrderCase,
} from '../../../../../../packages/db/src/__tests__/lesson-order-cases';
import { attemptProgress } from '../../../../test/learning';
import { changed, ITEMS, only, outline } from '../../../../test/outline';
import {
  doneIn,
  isSingle,
  itemsOf,
  openNext,
  opensAs,
  opensAfterIn,
  placeOf,
  withAttemptAt,
} from '../outline-model';
import type { MyOutline } from '../../../_api/my-outline';

const DONE = '2026-12-06T10:00:00.000Z';
const titles = (itemId: string) => {
  const place = placeOf(outline(), itemId);
  return place && [place.previous?.title, place.module.title, place.number, place.next?.title];
};

describe('where an item is in its course', () => {
  it('skips optional lessons when finding the next required lesson', () => {
    const data = changed(outline(), (item) => ({
      ...item,
      optional: item.id === ITEMS.objections,
    }));
    expect(openNext(data)?.id).toBe(ITEMS.pricing);
    expect(opensAfterIn(itemsOf(data)).has(ITEMS.pricing)).toBe(false);
  });

  it('goes on from one module to the next, and ends at both ends', () => {
    expect(titles(ITEMS.welcome)).toEqual([undefined, 'The basics', 1, 'Price objections']);
    expect(titles(ITEMS.objections)).toEqual(['Welcome', 'The basics', 2, 'Our pricing page']);
    expect(titles(ITEMS.game)).toEqual(['Our pricing page', 'Practice', 2, undefined]);
  });

  it('is nowhere once the item was taken out', () => {
    expect(placeOf(only(ITEMS.welcome), ITEMS.game)).toBeNull();
  });

  it('steps over a module that holds nothing', () => {
    const [basics, practice] = outline().modules;
    const modules = [
      { ...basics!, items: basics!.items.slice(0, 1) },
      { ...basics!, id: 'empty', items: [] },
      practice!,
    ];
    expect(placeOf(outline({ modules }), ITEMS.welcome)?.next?.title).toBe('Our pricing page');
  });
});

describe('what the server says of one item', () => {
  const after = (itemId: string, completedAt: string | null) =>
    placeOf(withAttemptAt(outline(), itemId, attemptProgress({ completedAt })), itemId)?.item.state;

  it('forgets where a video was left, until the course is read again', () => {
    const video = { uploaded: true, resumeAtSeconds: 200 };
    const source = changed(outline(), (item) =>
      item.id === ITEMS.objections ? { ...item, video } : item,
    );
    const now = withAttemptAt(source, ITEMS.objections, attemptProgress());
    expect(placeOf(source, ITEMS.objections)?.item.video).toEqual(video);
    expect(placeOf(now, ITEMS.objections)?.item.video).toEqual({ ...video, resumeAtSeconds: 0 });
  });

  it('changes that item and no other', () => {
    expect(after(ITEMS.pricing, null)).toBe('in_progress');
    expect(after(ITEMS.pricing, DONE)).toBe('completed');
    const now = withAttemptAt(outline(), ITEMS.pricing, attemptProgress({ completedAt: DONE }));
    expect(doneIn(itemsOf(now))).toBe(2);
    expect(now.state).toBe('in_progress');
  });

  it('never takes a completion back', () => {
    expect(after(ITEMS.welcome, null)).toBe('completed');
  });
});

it('knows a course of one item, whatever modules it has', () => {
  expect(isSingle(outline())).toBe(false);
  expect(isSingle(changed(outline(), (item) => (item.id === ITEMS.game ? item : null)))).toBe(true);
});

// The browser uses course order alone. The server checks package prerequisites.
const lessonsOf = ({ modules, optional = [] }: OrderCase) =>
  modules
    .flat()
    .map((lesson, at) => ({
      id: String(at),
      title: `Lesson ${at}`,
      optional: optional.includes(at),
      lesson,
    }))
    .filter(({ lesson }) => !isGone(lesson))
    .map(({ lesson, ...named }) => ({ ...named, state: STATE[lesson as keyof typeof STATE] }));
const STATE = { new: 'not_started', begun: 'in_progress', done: 'completed' } as const;

describe('what a lesson of a course in order waits for', () => {
  const cases = ORDER_CASES.filter(
    ({ inOrder, prerequisite }) => inOrder !== false && !prerequisite,
  );
  it.each(cases)('$name', (row) => {
    const locked = [...opensAfterIn(lessonsOf(row)).keys()].map(Number);
    expect(locked).toEqual(row.locked);
  });
});

describe('lessons in order with a day to come', () => {
  it.each(DAY_CASES)('$name', (row) => {
    const { lessons, waits } = dayCase(row);
    expect(Object.fromEntries(opensAfterIn(lessons))).toEqual(waits);
  });
});

/** A unfinished, B untouched, C begun before the order was switched on, D waiting for C. */
function beganAhead(): MyOutline {
  const [a, b, c, d] = [ITEMS.welcome, ITEMS.objections, ITEMS.pricing, ITEMS.game];
  const waits: Record<string, string> = { [b]: a, [d]: c };
  return changed(outline(), (item) => {
    const after = waits[item.id];
    const begun = item.id === a || item.id === c;
    const open = { ...item, state: begun ? 'in_progress' : 'not_started', attempt: null } as const;
    return after ? { ...open, opensAfter: { id: after, title: 'Before' } } : open;
  });
}

const waitsFor = (source: MyOutline, itemId: string) =>
  placeOf(source, itemId)?.item.opensAfter?.id;

describe('the lessons that waited for the one just finished', () => {
  const finish = (source: MyOutline, itemId: string) =>
    withAttemptAt(source, itemId, attemptProgress({ completedAt: DONE }));

  it('keeps a package condition until the server confirms the reported status', () => {
    const opensAfter = {
      id: ITEMS.pricing,
      title: 'Pricing',
      condition: 'you pass the quiz',
      alternatives: [ITEMS.pricing],
    };
    const source = changed(outline(), (item) =>
      item.id === ITEMS.game ? { ...item, opensAfter } : item,
    );
    expect(waitsFor(finish(source, ITEMS.pricing), ITEMS.game)).toBe(ITEMS.pricing);
  });
  it('does not guess which course waits to lift when a package can change the order', () => {
    const source = changed(beganAhead(), (item) =>
      item.id === ITEMS.game ? { ...item, hasPrerequisites: true } : item,
    );
    expect(waitsFor(finish(source, ITEMS.welcome), ITEMS.objections)).toBe(ITEMS.welcome);
  });
  it('wait for the nearest earlier one still unfinished', () => {
    const now = finish(beganAhead(), ITEMS.pricing);
    expect(placeOf(now, ITEMS.game)?.item.opensAfter).toEqual({
      id: ITEMS.objections,
      title: 'Price objections',
    });
    expect(waitsFor(now, ITEMS.objections)).toBe(ITEMS.welcome);
  });

  it('wait no more where nothing before them is left to do', () => {
    const now = finish(beganAhead(), ITEMS.welcome);
    expect(waitsFor(now, ITEMS.objections)).toBeUndefined();
    expect(waitsFor(now, ITEMS.game)).toBe(ITEMS.pricing);
  });

  it('are left alone by news that completes nothing', () => {
    const now = withAttemptAt(beganAhead(), ITEMS.pricing, attemptProgress());
    expect(waitsFor(now, ITEMS.game)).toBe(ITEMS.pricing);
  });
});

it('opens a course of one lesson as that lesson, unless there is a text around it', () => {
  const one = only(ITEMS.welcome);
  expect(opensAs(one)?.title).toBe('Welcome');
  expect(opensAs(outline())).toBeUndefined();
  const above = changed(one, (item) => ({ ...item, textAbove: 'Read on.' }));
  expect(opensAs(above)).toBeUndefined();
  const modules = one.modules.map((module) => ({ ...module, textBelow: 'Well done.' }));
  expect(opensAs({ ...one, modules })).toBeUndefined();
});
