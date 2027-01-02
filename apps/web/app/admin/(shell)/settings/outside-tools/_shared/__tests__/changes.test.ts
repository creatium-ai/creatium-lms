// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { connectOtherLms, endSharing, shareCourse } from '../changes';
import { aShared, COURSE_ID, OTHER_LMS, SHARED_ID } from '../../../../../../../test/lti-shared';

const api = vi.hoisted(() => ({
  addSharedCourse: vi.fn(),
  changeSharedCourse: vi.fn(),
  removeSharedCourse: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('../../../../../../_api/lti-shared', () => api);
vi.mock('next/cache', () => ({ revalidatePath: api.revalidatePath }));
vi.spyOn(console, 'info').mockImplementation(() => undefined);

const ADD = { name: 'Partner campus', courseId: COURSE_ID };
const ok = (data: unknown) => ({ ok: true, data });
const no = (kind: string) => ({ ok: false, kind });
const refused = (reason: string) => ({ kind: 'refused', reason, requestId: null });

beforeEach(() => Object.values(api).forEach((mock) => mock.mockReset()));

it('shares a course and has the page read itself again', async () => {
  api.addSharedCourse.mockResolvedValue(ok(aShared()));
  expect(await shareCourse(ADD)).toEqual({ kind: 'saved', shared: aShared() });
  expect(api.revalidatePath).toHaveBeenCalled();
});

it('sends nothing that the API would refuse', async () => {
  expect(await shareCourse({ ...ADD, courseId: 'x' })).toEqual({ kind: 'invalid' });
  expect(await shareCourse({ ...ADD, role: 'admin' })).toEqual({ kind: 'invalid' });
  const otherLms = { ...OTHER_LMS, tokenUrl: 'javascript:alert(1)' };
  expect(await connectOtherLms(SHARED_ID, { otherLms })).toEqual({ kind: 'invalid' });
  expect(await connectOtherLms('x', { otherLms: OTHER_LMS })).toEqual(refused('failed'));
  expect(await endSharing(undefined)).toEqual(refused('failed'));
  expect(api.addSharedCourse).not.toHaveBeenCalled();
  expect(api.changeSharedCourse).not.toHaveBeenCalled();
  expect(api.removeSharedCourse).not.toHaveBeenCalled();
});

it('says when somebody else changed it first, and when an address is refused', async () => {
  const change = { otherLms: OTHER_LMS, sendScores: true, was: aShared().updatedAt };
  api.changeSharedCourse.mockResolvedValueOnce(no('conflict'));
  expect(await connectOtherLms(SHARED_ID, change)).toEqual(refused('moved'));
  api.changeSharedCourse.mockResolvedValueOnce({ ...no('invalid'), paths: ['otherLms.tokenUrl'] });
  expect(await connectOtherLms(SHARED_ID, change)).toEqual({ kind: 'invalid' });
  expect(api.changeSharedCourse).toHaveBeenCalledWith(SHARED_ID, change);
});

it('ends the sharing', async () => {
  api.removeSharedCourse.mockResolvedValueOnce(ok(null));
  expect(await endSharing(SHARED_ID)).toEqual({ kind: 'removed' });
  api.removeSharedCourse.mockResolvedValueOnce(no('forbidden'));
  expect(await endSharing(SHARED_ID)).toEqual(refused('not_allowed'));
});
