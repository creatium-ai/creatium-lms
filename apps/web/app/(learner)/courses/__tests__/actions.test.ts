import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID, myCourse } from '../../../../test/learning';
import type { FailureCode } from '../../../_api/call';
import { enrollInCourse, joinCourseByCode, takeBackRequest } from '../../../_api/course-catalog';
import { readMyCourse } from '../../../_api/learning';
import type { CodeAnswer } from '../../_courses/join-code';
import type { EnrollAnswer } from '../../_courses/offers';
import { enroll, joinWithCode } from '../(list)/actions';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../_api/course-catalog', () => ({
  enrollInCourse: vi.fn(),
  takeBackRequest: vi.fn(),
  joinCourseByCode: vi.fn(),
}));
vi.mock('../../../_api/learning', () => ({ readMyCourse: vi.fn() }));

const refuse = (code: FailureCode, status: number) =>
  vi.mocked(enrollInCourse).mockResolvedValue({
    ok: false,
    failure: { code, status, requestId: null },
  });

beforeEach(() => {
  vi.mocked(revalidatePath).mockReset();
  vi.mocked(enrollInCourse).mockReset();
  vi.mocked(readMyCourse)
    .mockReset()
    .mockResolvedValue({
      ok: false,
      failure: { code: 'unreachable', status: 0, requestId: null },
    });
});

it('enrolls a new learner without another read', async () => {
  vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status: 'joined' } });
  expect(await enroll(COURSE_ID)).toBe('enrolled');
  expect(enrollInCourse).toHaveBeenCalledWith(COURSE_ID);
  expect(readMyCourse).not.toHaveBeenCalled();
  // A new page would move the course to another place in the list.
  expect(revalidatePath).not.toHaveBeenCalled();
});

it.each(['requested', 'waitlisted'] as const)('says that they are %s', async (status) => {
  vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status } });
  expect(await enroll(COURSE_ID)).toBe(status);
});

it('takes a request back and says what they can do now', async () => {
  const back = vi.mocked(takeBackRequest);
  back.mockResolvedValueOnce({ ok: true, data: { status: 'taken_back', join: 'waitlist' } });
  expect(await enroll(COURSE_ID, true)).toBe('waitlist');
  back.mockResolvedValueOnce({ ok: true, data: { status: 'taken_back' } });
  expect(await enroll(COURSE_ID, true)).toBe('open');
  back.mockResolvedValueOnce({ ok: true, data: { status: 'taken_back', needsCode: true } });
  expect(await enroll(COURSE_ID, true)).toBe('code');
  expect(enrollInCourse).not.toHaveBeenCalled();
});

it('asks nothing about a bad id', async () => {
  expect(await enroll('../other')).toBe('unavailable');
  expect(enrollInCourse).not.toHaveBeenCalled();
});

const failed = 'failed';
const refused = 'refused';
it('retries an existing enrollment after a failed or rejected read', async () => {
  vi.mocked(enrollInCourse).mockResolvedValue({ ok: true, data: { status: 'already_enrolled' } });
  expect(await enroll(COURSE_ID)).toBe(failed);
  vi.mocked(readMyCourse).mockRejectedValueOnce(new Error('offline'));
  expect(await enroll(COURSE_ID)).toBe(failed);
  const pathDueAt = '2099-05-14T23:59:59.000Z';
  const data = myCourse({ pathDueAt, dueAt: '2099-06-01T00:00:00.000Z' });
  vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data });
  expect(await enroll(COURSE_ID)).toMatchObject({ key: data.enrolmentId, dueAt: pathDueAt });
  expect(readMyCourse).toHaveBeenCalledTimes(3);
});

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

describe('joining with a code', () => {
  const CODE = 'abcd 2345';
  const answer = (code: FailureCode, status: number) =>
    vi.mocked(joinCourseByCode).mockResolvedValue({
      ok: false,
      failure: { code, status, requestId: null },
    });
  beforeEach(() => vi.mocked(joinCourseByCode).mockReset());

  it.each(['joined', 'already_enrolled'] as const)(
    'names the course to open when %s, and has the list read again',
    async (status) => {
      const data = { status, courseId: COURSE_ID };
      vi.mocked(joinCourseByCode).mockResolvedValue({ ok: true, data });
      expect(await joinWithCode(CODE)).toEqual({ courseId: COURSE_ID });
      expect(joinCourseByCode).toHaveBeenCalledWith({ code: CODE });
      expect(revalidatePath).toHaveBeenCalledWith('/courses');
    },
  );

  it.each(['requested', 'waitlisted'] as const)('opens nothing when %s', async (status) => {
    const data = { status, courseId: COURSE_ID };
    vi.mocked(joinCourseByCode).mockResolvedValue({ ok: true, data });
    expect(await joinWithCode(CODE)).toBe(status);
    // The list read again would take away the words that say so.
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('asks nothing about what cannot be a code', async () => {
    expect(await joinWithCode('x'.repeat(65))).toBe('wrong');
    expect(await joinWithCode(CODE, '../other')).toBe('wrong');
    expect(joinCourseByCode).not.toHaveBeenCalled();
  });

  it.each<[FailureCode, number, CodeAnswer]>([
    ['not_found', 404, 'wrong'],
    ['too_many_requests', 429, 'too_many'],
    ['unreachable', 0, failed],
    ['deactivated', 403, refused],
  ])('answers %s', async (code, status, expected) => {
    answer(code, status);
    expect(await joinWithCode(CODE, COURSE_ID)).toBe(expected);
  });
});
