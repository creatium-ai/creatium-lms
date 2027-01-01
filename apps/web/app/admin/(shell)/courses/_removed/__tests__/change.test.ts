// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { itemId, theModules } from '../../../../../../test/modules';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { fetchRemovedItems, restoreRemovedItem } from '../../../../../_api/removed-items';
import { restoreLesson } from '../change';
import { answerText, REMOVED_COPY } from '../copy';
import { loadOlder, loadRemoved } from '../load';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/removed-items', () => ({
  fetchRemovedItems: vi.fn(),
  restoreRemovedItem: vi.fn(),
}));

const LESSON = itemId(8);
const REMOVAL = '2024-11-05T10:00:00.123456Z';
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
    expect(await restoreLesson(COURSE_ID, LESSON, REMOVAL)).toEqual({
      kind: 'restored',
      module: 'Practice',
    });
    expect(restoreRemovedItem).toHaveBeenCalledWith(COURSE_ID, LESSON, REMOVAL, undefined);
    expect(drawnAgain()).toEqual(PAGES);
  });

  it('names an unnamed last module by its position', async () => {
    const data = theModules();
    data.modules[1]!.title = 'Untitled';
    vi.mocked(restoreRemovedItem).mockResolvedValue({ ok: true, data });
    expect(await restoreLesson(COURSE_ID, LESSON, REMOVAL)).toEqual({
      kind: 'restored',
      module: 'Module 2',
    });
  });

  it.each([
    ['moduleId', 'module_full', /last module already has 100 lessons/],
    ['courseId', 'course_full', /already has 200 lessons/],
    ['durationSeconds', 'no_length', /length of this video/],
    ['modules', 'only_optional', /at least one required lesson/],
    [LESSON, 'not_openable', /could not open this lesson/],
  ])('does not come back for the reason %s', async (path, why, text) => {
    refusing({ kind: 'conflict', paths: [path] });
    const result = await restoreLesson(COURSE_ID, LESSON, REMOVAL);
    expect(result).toEqual({ kind: 'in_the_way', why });
    const told = answerText('Ladders', result);
    expect(told).toMatch(text);
    expect(told).toContain('“Ladders” was not restored.');
    expect(drawnAgain()).toEqual([]);
  });

  it('says of a classroom session that its dates were canceled', () => {
    const back = { kind: 'restored', module: 'Practice' } as const;
    expect(answerText('Ladders', back, 'session')).toBe(
      `${answerText('Ladders', back, 'page')} ${REMOVED_COPY.session}`,
    );
  });

  it('sends the exact removal and publication confirmation', async () => {
    await restoreLesson(COURSE_ID, LESSON, REMOVAL, true);

    expect(restoreRemovedItem).toHaveBeenCalledWith(COURSE_ID, LESSON, REMOVAL, true);
  });

  it('refreshes the course and removed list when the course was published', async () => {
    refusing({ kind: 'conflict', paths: ['query.wasPublished'] });
    vi.mocked(fetchRemovedItems).mockResolvedValue({
      ok: true,
      data: { items: [], nextCursor: null },
    });

    expect(await restoreLesson(COURSE_ID, LESSON, REMOVAL)).toEqual({
      kind: 'restore_needs_confirmation',
      list: { kind: 'read', page: { lessons: [], next: null } },
    });
    expect(fetchRemovedItems).toHaveBeenCalledWith(COURSE_ID, undefined);
    expect(drawnAgain()).toContain(`/admin/courses/${COURSE_ID}`);
    expect(restoreRemovedItem).toHaveBeenCalledTimes(1);
  });

  it('leaves the list when it is not there any more', async () => {
    refusing({ kind: 'not_found' });
    const result = await restoreLesson(COURSE_ID, LESSON, REMOVAL);
    expect(answerText('Ladders', result)).toContain('“Ladders” is no longer here');
    expect(drawnAgain()).toEqual(PAGES);
  });

  it('is refused in plain words for a reason this page does not know', async () => {
    refusing({ kind: 'conflict' });
    const result = await restoreLesson(COURSE_ID, LESSON, REMOVAL);
    expect(answerText('Ladders', result)).toContain('does not fit');
  });

  it.each([
    ['../courses', REMOVAL],
    [LESSON, 'yesterday'],
  ])('is not asked for with %s and %s', async (lesson, removal) => {
    expect(await restoreLesson(COURSE_ID, lesson, removal)).toMatchObject({ kind: 'failed' });
    expect(restoreRemovedItem).not.toHaveBeenCalled();
  });
});

describe('a lesson that was restored and removed again since it was seen', () => {
  const TOLD =
    '“Ladders” was not restored. It was restored and removed again since you opened this list, so it may have changed.';
  beforeEach(() => refusing({ kind: 'conflict', paths: ['query.removal'] }));

  it('stays out, and the list is read again', async () => {
    const data = { items: [], nextCursor: 'more' };
    vi.mocked(fetchRemovedItems).mockResolvedValue({ ok: true, data });
    const result = await restoreLesson(COURSE_ID, LESSON, REMOVAL);
    const page = { lessons: [], next: 'more' };
    expect(result).toEqual({ kind: 'removed_again', list: { kind: 'read', page } });
    expect(fetchRemovedItems).toHaveBeenCalledWith(COURSE_ID, undefined);
    expect(answerText('Ladders', result)).toBe(`${TOLD} The list is up to date now.`);
  });

  it('does not say that the list is up to date when it could not be read', async () => {
    const failure = { kind: 'unavailable', reason: 'network' } as const;
    vi.mocked(fetchRemovedItems).mockResolvedValue({ ok: false, ...failure });
    const result = await restoreLesson(COURSE_ID, LESSON, REMOVAL);
    expect(answerText('Ladders', result)).toBe(
      `${TOLD} The removed lessons could not be loaded. Check your connection, then try again.`,
    );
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
    expect(await loadOlder(COURSE_ID, 'more')).toEqual({ kind: 'read', page });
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
