import { COMPANY_HEADERS } from '@open-lms/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID, myCourse } from '../../../test/learning';
import { personWith } from '../../../test/me';
import { readMyCourse } from '../../_api/learning';
import { readMyLms } from '../../_api/my-lms';
import { courseElsewhere } from '../course-elsewhere';

vi.mock('../../_api/learning', () => ({ readMyCourse: vi.fn() }));
vi.mock('../../_api/my-lms', () => ({ readMyLms: vi.fn() }));
vi.mock('../../_auth/session', () => ({
  apiBaseUrl: () => 'http://api.example.test',
  getAccessToken: () => Promise.resolve('token'),
  isRenewalPending: () => Promise.resolve(false),
}));

const lms = (slug: string) => ({ id: `id-of-${slug}`, slug });
const PINE = lms('pine');
const BIRCH = lms('birch');
const OAK = lms('oak');
const several = { ...personWith(), manyLms: true as const };
const refusal = (code: 'not_found' | 'not_enrolled', status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

/** The course is in `where`. Everywhere else the API answers `otherwise`. */
const courseIn = (where: string | null, otherwise = refusal('not_found', 404)) =>
  vi
    .mocked(readMyCourse)
    .mockImplementation(async (_course, context) =>
      context?.company?.[COMPANY_HEADERS.open] === where
        ? { ok: true, data: myCourse() }
        : otherwise,
    );

beforeEach(() => {
  vi.mocked(readMyCourse).mockReset();
  const items = [PINE, BIRCH, OAK].map((one) => ({ ...one, open: one === PINE }));
  vi.mocked(readMyLms)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items, canCreate: false } } as never);
});

it('leads to the other LMS of the person that has the course', async () => {
  courseIn(OAK.id);
  expect(await courseElsewhere(several, COURSE_ID)).toBe(
    `/account/lms/open?address=oak&course=${COURSE_ID}`,
  );
});

it('leads to the item of the link in that other LMS', async () => {
  courseIn(OAK.id);
  expect(await courseElsewhere(several, COURSE_ID, 'item-1')).toBe(
    `/account/lms/open?address=oak&course=${COURSE_ID}&item=item-1`,
  );
});

it('asks each of their other LMSs by its id, and refuses an answer for a different one', async () => {
  courseIn(null);
  await courseElsewhere(several, COURSE_ID);
  expect(vi.mocked(readMyCourse).mock.calls.map(([, context]) => context?.company)).toEqual(
    [BIRCH, OAK].map(({ id }) => ({ [COMPANY_HEADERS.open]: id, [COMPANY_HEADERS.page]: id })),
  );
});

it.each([
  ['none of their LMSs has it', refusal('not_found', 404)],
  ['another one has it, and not for them', refusal('not_enrolled', 403)],
])('says nothing when %s', async (_why, answer) => {
  courseIn(null, answer);
  expect(await courseElsewhere(several, COURSE_ID)).toBeNull();
});

it('asks nothing for someone with one LMS', async () => {
  expect(await courseElsewhere(personWith(), COURSE_ID)).toBeNull();
  expect(readMyLms).not.toHaveBeenCalled();
  expect(readMyCourse).not.toHaveBeenCalled();
});
