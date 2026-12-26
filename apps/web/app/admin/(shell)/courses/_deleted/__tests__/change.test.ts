// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course } from '../../../../../_api/course-shape';
import { deleteCourseForGood, restoreCourse } from '../../../../../_api/deleted-courses';
import { deleteForGood, restoreDeleted } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/deleted-courses', () => ({
  restoreCourse: vi.fn(),
  deleteCourseForGood: vi.fn(),
}));

const ID = '0c1f7f2e-7f0c-4b53-9c1b-0f1f7a5f2b10';
const LOST = { enrolmentRules: 2, learningPaths: 1 };
const drawnAgain = () => vi.mocked(revalidatePath).mock.calls.flat();
const EVERY_LIST = ['/admin/courses/deleted', '/admin/courses', '/admin/courses/library/own'];

beforeEach(() => {
  vi.clearAllMocks();
  const data = { course: { id: ID } as Course, lost: LOST };
  vi.mocked(restoreCourse).mockResolvedValue({ ok: true, data });
  vi.mocked(deleteCourseForGood).mockResolvedValue({ ok: true, data: { id: ID } });
});

describe('a deleted course', () => {
  it('is restored, says what it lost, and every list is drawn again', async () => {
    expect(await restoreDeleted(ID)).toEqual({ kind: 'restored', lost: LOST });
    expect(restoreCourse).toHaveBeenCalledWith(ID);
    expect(drawnAgain()).toEqual(EVERY_LIST);
  });

  it('is deleted for good', async () => {
    expect(await deleteForGood(ID)).toEqual({ kind: 'gone_for_good' });
    expect(deleteCourseForGood).toHaveBeenCalledWith(ID);
    expect(drawnAgain()).toEqual(EVERY_LIST);
  });

  it.each([
    ['restored', restoreDeleted, restoreCourse],
    ['deleted for good', deleteForGood, deleteCourseForGood],
  ])('that is not there any more is not %s, and leaves the lists', async (_, change, call) => {
    vi.mocked(call).mockResolvedValue({ ok: false, kind: 'not_found' });
    expect(await change(ID)).toEqual({ kind: 'gone' });
    expect(drawnAgain()).toEqual(EVERY_LIST);
  });

  it('stays in the lists as they are when it was refused', async () => {
    vi.mocked(deleteCourseForGood).mockResolvedValue({ ok: false, kind: 'conflict' });
    expect(await deleteForGood(ID)).toEqual({ kind: 'conflict' });
    expect(drawnAgain()).toEqual([]);
  });

  it.each([restoreDeleted, deleteForGood])(
    'is not asked for by an id that is none',
    async (run) => {
      expect(await run('../courses')).toEqual({ kind: 'failed', requestId: null });
      expect(restoreCourse).not.toHaveBeenCalled();
      expect(deleteCourseForGood).not.toHaveBeenCalled();
    },
  );
});
