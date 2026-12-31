import { revalidatePath } from 'next/cache';
import { beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/courses';
import type { FailureCode } from '../../../_api/call';
import { enrollInCourse } from '../../../_api/course-catalog';
import { readMyCourse } from '../../../_api/learning';
import type { EnrollAnswer } from '../../_courses/offers';
import { enroll } from '../(list)/actions';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../_api/course-catalog', () => ({ enrollInCourse: vi.fn() }));
vi.mock('../../../_api/learning', () => ({ readMyCourse: vi.fn() }));

const refuse = (code: FailureCode, status: number) =>
  vi.mocked(enrollInCourse).mockResolvedValue({
    ok: false,
    failure: { code, status, requestId: null },
  });

beforeEach(() => {
  vi.mocked(enrollInCourse).mockReset();
  vi.mocked(readMyCourse)
    .mockReset()
    .mockResolvedValue({
      ok: false,
      failure: { code: 'unreachable', status: 0, requestId: null },
    });
});

it.each(['joined', 'already_enrolled'] as const)('enrolls: %s', async (status) => {
  vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status } });
  expect(await enroll(COURSE_ID)).toBe('enrolled');
  expect(enrollInCourse).toHaveBeenCalledWith(COURSE_ID);
  expect(readMyCourse).toHaveBeenCalledTimes(status === 'joined' ? 0 : 1);
  // A new page would move the course to another place in the list.
  expect(revalidatePath).not.toHaveBeenCalled();
});

it('asks nothing about a bad id', async () => {
  expect(await enroll('../other')).toBe('unavailable');
  expect(enrollInCourse).not.toHaveBeenCalled();
});

const failed = 'failed';
const refused = 'refused';
it.each<[FailureCode, number, EnrollAnswer]>([
  ['not_found', 404, 'unavailable'],
  ['internal', 500, failed],
  ['unreachable', 0, failed],
  ['auth_unavailable', 503, failed],
  ['unauthenticated', 401, refused],
  ['company_changed', 409, refused],
  ['deactivated', 403, refused],
  ['company_closed', 403, refused],
  ['email_not_verified', 403, refused],
])('answers %s', async (code, status, expected) => {
  refuse(code, status);
  expect(await enroll(COURSE_ID)).toBe(expected);
});
