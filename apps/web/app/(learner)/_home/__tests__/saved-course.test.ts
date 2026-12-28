// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listMyCourses, readMyCourse, readMyProfile } from '../../../_api/learning';
import { myCourse } from '../../../../test/learning';
import { aLearnerPath } from '../../../../test/learner-paths';
import { loadPaths } from '../../_learning/paths';
import { loadLearnerHome, loadOlderDue } from '../load';

vi.mock('react', async (load) => ({
  ...(await load<object>()),
  // Once per page in the app; each test is a page of its own.
  cache: (read: unknown) => read,
}));
vi.mock('../../_learning/paths', () => ({ loadPaths: vi.fn() }));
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
  vi.mocked(loadPaths).mockResolvedValue([]);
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

  it('reads only the first visible course page when there are no older courses', async () => {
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

it('shows path-only and earlier path dates without waiting for the next picker page', async () => {
  const dueAt = '2027-01-01T18:00:00Z';
  const own = '2027-01-11T23:59:59Z';
  vi.mocked(loadPaths).mockResolvedValue([
    aLearnerPath('Safety', [course(1).course, course(2).course], { dueAt }),
  ]);
  vi.mocked(listMyCourses).mockResolvedValueOnce({
    ok: true,
    data: { items: [course(1), { ...course(2), dueAt: own }], nextCursor: 'later' },
  });
  expect(await loadLearnerHome()).toMatchObject({
    ok: true,
    data: {
      courses: [
        { id: id(1), due: { at: dueAt } },
        { id: id(2), due: { at: dueAt } },
      ],
      hasMore: true,
    },
  });
  expect(vi.mocked(listMyCourses).mock.calls).toEqual([[undefined]]);
});

it('looks beyond the first page for older courses due on a path and stops on a repeated cursor', async () => {
  const dueAt = '2027-01-01T18:00:00Z';
  vi.mocked(loadPaths).mockResolvedValue([aLearnerPath('Safety', [course(3).course], { dueAt })]);
  vi.mocked(listMyCourses)
    .mockResolvedValueOnce({ ok: true, data: { items: [course(1)], nextCursor: 'later' } })
    .mockResolvedValueOnce({ ok: true, data: { items: [course(3)], nextCursor: 'later' } });
  expect(await loadOlderDue()).toMatchObject([{ id: id(3), due: { at: dueAt } }]);
  expect(vi.mocked(listMyCourses).mock.calls).toEqual([[undefined], ['later']]);
});

it('retains the earliest three known dates if paths and an older page are unavailable', async () => {
  const at = (day: number) => ({ ...course(day), dueAt: '2027-01-0' + day + 'T18:00:00Z' });
  vi.mocked(loadPaths).mockResolvedValue(null);
  vi.mocked(listMyCourses)
    .mockResolvedValueOnce({ ok: true, data: { items: [course(1)], nextCursor: 'later' } })
    .mockResolvedValueOnce({
      ok: true,
      data: {
        items: [at(5), at(4), at(6), at(4), { ...at(1), state: 'completed' }],
        nextCursor: 'older',
      },
    })
    .mockResolvedValueOnce({ ok: true, data: { items: [at(2), at(3)], nextCursor: 'last' } })
    .mockResolvedValueOnce({
      ok: false,
      failure: { code: 'not_found', status: 404, requestId: null },
    });
  expect((await loadOlderDue()).map((card) => card.id)).toEqual([id(2), id(3), id(4)]);
});
