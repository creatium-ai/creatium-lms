// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { deleteCourse } from '../../../../../_api/courses';
import { removeCourse } from '../delete';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({ deleteCourse: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe('deleting a course', () => {
  it('takes it off both lists of courses', async () => {
    vi.mocked(deleteCourse).mockResolvedValue({ ok: true, data: { id: COURSE_ID } });
    expect(await removeCourse(COURSE_ID, false)).toEqual({ kind: 'deleted' });
    expect(deleteCourse).toHaveBeenCalledWith(COURSE_ID, false);
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ['/admin/courses'],
      ['/admin/courses/library/own'],
    ]);
  });

  it.each([
    ['conflict', { kind: 'conflict' }],
    ['not_found', { kind: 'gone' }],
    ['forbidden', { kind: 'forbidden' }],
  ] as const)('says why when the API answers %s', async (kind, expected) => {
    vi.mocked(deleteCourse).mockResolvedValue({ ok: false, kind });
    expect(await removeCourse(COURSE_ID, false)).toEqual(expected);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('says that it was published meanwhile, and has the page read again', async () => {
    const paths = ['wasPublished'];
    vi.mocked(deleteCourse).mockResolvedValue({ ok: false, kind: 'conflict', paths });
    expect(await removeCourse(COURSE_ID, false)).toEqual({ kind: 'published_meanwhile' });
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([[`/admin/courses/${COURSE_ID}`]]);
  });

  it.each([undefined, 'false'])(
    'asks nothing of the API without what was seen: %j',
    async (seen) => {
      expect(await removeCourse(COURSE_ID, seen)).toMatchObject({ kind: 'failed' });
      expect(deleteCourse).not.toHaveBeenCalled();
    },
  );

  it('asks nothing of the API for what is no course id', async () => {
    expect(await removeCourse('../people', false)).toMatchObject({ kind: 'failed' });
    expect(deleteCourse).not.toHaveBeenCalled();
  });
});
