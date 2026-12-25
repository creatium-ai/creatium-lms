// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listMyCourses, readMyCourse, readMyProfile } from '../../../_api/learning';
import { myCourse } from '../../../../test/learning';
import { loadLearnerHome } from '../load';

vi.mock('react', async (load) => ({
  ...(await load<object>()),
  // Once per page in the app; each test is a page of its own.
  cache: (read: unknown) => read,
}));
vi.mock('../coach', () => ({ coachFromSettings: () => null, loadCoach: async () => null }));
vi.mock('../../../_api/learning', () => ({
  listMyCourses: vi.fn(),
  readMyCourse: vi.fn(),
  readMyOutline: vi.fn(),
  readMyProfile: vi.fn(),
  readMySummary: vi.fn(),
}));

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const course = (n: number) =>
  myCourse({
    enrolmentId: id(n),
    course: { ...myCourse().course, id: id(n), title: `Course ${n}` },
  });
const answerList = (activeCourseId?: string | null) =>
  vi.mocked(listMyCourses).mockResolvedValue({
    ok: true,
    data: { items: [course(1), course(2), course(3)], nextCursor: null, activeCourseId },
  });

async function openedOn(choice: Parameters<typeof loadLearnerHome>[0]) {
  const home = await loadLearnerHome(choice);
  return home.ok ? home.data.active?.id : home;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readMyProfile).mockResolvedValue({
    ok: true,
    data: { skills: [] } as never,
  });
});

describe('the course the home opens on', () => {
  it('is the one kept in the account, before the one they were in last', async () => {
    answerList(id(2));
    expect(await openedOn({ last: Promise.resolve(id(3)) })).toBe(id(2));
  });

  it('is the one in the address before the one that is kept', async () => {
    answerList(id(2));
    expect(await openedOn({ asked: id(3) })).toBe(id(3));
  });

  it.each([
    ['none was picked', null],
    ['the API does not keep it', undefined],
  ])('stays as it was while %s', async (_when, activeCourseId) => {
    answerList(activeCourseId);
    expect(await openedOn({ last: Promise.resolve(id(3)) })).toBe(id(3));
    expect(await openedOn({})).toBe(id(1));
  });

  it('is found also when it is on a later page of the list, with one more read', async () => {
    answerList(id(7));
    vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: course(7) });
    expect(await openedOn({})).toBe(id(7));
    expect(vi.mocked(readMyCourse).mock.calls).toEqual([[id(7)]]);
  });

  it('is one of the others when the kept one can no longer be read', async () => {
    answerList(id(7));
    vi.mocked(readMyCourse).mockResolvedValue({
      ok: false,
      failure: { code: 'not_found', status: 404, requestId: null },
    });
    expect(await openedOn({})).toBe(id(1));
  });

  it('asks the API no more than before', async () => {
    answerList(id(2));
    await openedOn({});
    expect(vi.mocked(listMyCourses)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(readMyCourse)).not.toHaveBeenCalled();
  });
});

it('says whether a choice can be kept', async () => {
  answerList(null);
  expect(await loadLearnerHome()).toMatchObject({ data: { keepsChoice: true } });
  answerList();
  expect(await loadLearnerHome()).toMatchObject({ data: { keepsChoice: false } });
});
