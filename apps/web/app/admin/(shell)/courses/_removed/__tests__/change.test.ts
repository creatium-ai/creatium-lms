// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { itemId, theModules } from '../../../../../../test/modules';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { fetchRemovedItems, restoreRemovedItem } from '../../../../../_api/removed-items';
import { restoreLesson } from '../change';
import { answerText } from '../copy';
import { loadOlder, loadRemoved } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/removed-items', () => ({
  fetchRemovedItems: vi.fn(),
  restoreRemovedItem: vi.fn(),
}));

const LESSON = itemId(8);
const drawnAgain = () => vi.mocked(revalidatePath).mock.calls.flat();
const PAGES = [
  `/admin/courses/${COURSE_ID}`,
  `/admin/courses/${COURSE_ID}/content`,
  '/admin/courses',
];
const refusing = (failure: ApiFailure) =>
  vi.mocked(restoreRemovedItem).mockResolvedValue({ ok: false, ...failure });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(restoreRemovedItem).mockResolvedValue({ ok: true, data: theModules() });
});

describe('a lesson that is restored', () => {
  it('is told with its module, and the pages of the course are drawn again', async () => {
    expect(await restoreLesson(COURSE_ID, LESSON)).toEqual({
      kind: 'restored',
      module: 'Practice',
    });
    expect(restoreRemovedItem).toHaveBeenCalledWith(COURSE_ID, LESSON);
    expect(drawnAgain()).toEqual(PAGES);
  });

  it.each([
    ['moduleId', 'module_full', /last module already has 100 lessons/],
    ['courseId', 'course_full', /already has 200 lessons/],
    ['durationSeconds', 'no_length', /length of this video/],
    [LESSON, 'not_openable', /could not open this lesson/],
  ])('does not come back for the reason %s', async (path, why, text) => {
    refusing({ kind: 'conflict', paths: [path] });
    const result = await restoreLesson(COURSE_ID, LESSON);
    expect(result).toEqual({ kind: 'in_the_way', why });
    const told = answerText('Ladders', result, true);
    expect(told).toMatch(text);
    expect(told).toContain('“Ladders” was not restored.');
    expect(drawnAgain()).toEqual([]);
  });

  it('leaves the list when it is not there any more', async () => {
    refusing({ kind: 'not_found' });
    const result = await restoreLesson(COURSE_ID, LESSON);
    expect(answerText('Ladders', result, false)).toContain('“Ladders” is no longer here');
    expect(drawnAgain()).toEqual(PAGES);
  });

  it('is refused in plain words for a reason this page does not know', async () => {
    refusing({ kind: 'conflict' });
    const result = await restoreLesson(COURSE_ID, LESSON);
    expect(answerText('Ladders', result, false)).toContain('does not fit');
  });

  it('is not asked for with anything but ids', async () => {
    expect(await restoreLesson(COURSE_ID, '../courses')).toMatchObject({ kind: 'failed' });
    expect(restoreRemovedItem).not.toHaveBeenCalled();
  });
});

describe('the lessons that can come back', () => {
  const divided = { id: COURSE_ID, moduleCounts: { modules: 1, items: 1 } };

  it('are read only for a course that is made of modules', async () => {
    expect(await loadRemoved({ id: COURSE_ID })).toBeNull();
    expect(fetchRemovedItems).not.toHaveBeenCalled();
  });

  it('say whether there are more of them', async () => {
    const data = { items: [], nextCursor: 'more' };
    vi.mocked(fetchRemovedItems).mockResolvedValue({ ok: true, data });
    expect(await loadRemoved(divided)).toEqual({ lessons: [], next: 'more' });
  });

  it('go on where the page before ended', async () => {
    const data = { items: [], nextCursor: null };
    vi.mocked(fetchRemovedItems).mockResolvedValue({ ok: true, data });
    const page = { lessons: [], next: null };
    expect(await loadOlder(COURSE_ID, 'more')).toEqual({ kind: 'older', page });
    expect(fetchRemovedItems).toHaveBeenLastCalledWith(COURSE_ID, 'more');
  });

  it.each([
    ['the course is gone', { kind: 'not_found' } as const, { kind: 'gone' }],
    [
      'no answer came',
      { kind: 'unavailable', reason: 'network' } as const,
      { kind: 'unreachable' },
    ],
  ])('say why the next page did not come: %s', async (_why, failure, told) => {
    vi.mocked(fetchRemovedItems).mockResolvedValue({ ok: false, ...failure });
    expect(await loadOlder(COURSE_ID, 'more')).toEqual(told);
  });

  it.each([
    ['../courses', 'more'],
    [COURSE_ID, ''],
    [COURSE_ID, undefined],
  ])('are not asked for with %j and %j', async (course, cursor) => {
    expect(await loadOlder(course, cursor)).toEqual({ kind: 'failed', requestId: null });
    expect(fetchRemovedItems).not.toHaveBeenCalled();
  });

  it('are left out when an older API does not know them', async () => {
    vi.mocked(fetchRemovedItems).mockResolvedValue({ ok: false, kind: 'error', requestId: null });
    expect(await loadRemoved(divided)).toBeNull();
  });
});
