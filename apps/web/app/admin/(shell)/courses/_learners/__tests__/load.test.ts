// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner, COURSE_ID } from '../../../../../../test/courses';
import { fetchCourseLearners } from '../../../../../_api/courses';
import { loadAmong } from '../among';
import { amongOf } from '../learner-filter';
import { loadLearners } from '../load';

vi.mock('../../../../../_api/courses', () => ({ fetchCourseLearners: vi.fn() }));
vi.mock('../../../../../_api/people', () => ({ fetchPeople: vi.fn() }));
vi.mock('../among', () => ({ loadAmong: vi.fn() }));

const api = vi.mocked(fetchCourseLearners);
const page = { ok: true as const, data: { items: [aLearner()], nextCursor: 'n2' } };

const TEAM = { kind: 'team', id: '33333333-3333-4333-8333-333333333301' } as const;
const GROUP = { ...TEAM, kind: 'group' } as const;
const NIGHT = { ...TEAM, name: 'Night shift', place: 'a team', below: false };
const GONE = { ok: false as const, kind: 'not_found' as const };

beforeEach(() => {
  api.mockReset();
  vi.mocked(loadAmong).mockReset().mockResolvedValue(NIGHT);
});

describe('one page of learners', () => {
  it('asks for the page in the address and carries the next one', async () => {
    api.mockResolvedValue({ ...page, data: { ...page.data, items: [aLearner()] } });
    expect(await loadLearners(COURSE_ID, 'n1')).toMatchObject({
      kind: 'learners',
      after: 'n1',
      next: 'n2',
    });
    expect(api).toHaveBeenCalledWith(COURSE_ID, 'limit=50&cursor=n1');
  });

  it('asks for the people the filter leaves, and says which filter it was', async () => {
    api.mockResolvedValue(page);
    expect(await loadLearners(COURSE_ID, 'n1', 'late')).toMatchObject({ status: 'late' });
    expect(api).toHaveBeenLastCalledWith(COURSE_ID, 'limit=50&status=late&cursor=n1');
    expect(await loadLearners(COURSE_ID, undefined, 'nonsense')).toMatchObject({ status: 'all' });
    expect(api).toHaveBeenLastCalledWith(COURSE_ID, 'limit=50');
  });

  it('keeps the filter when it starts again from the first page', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.cursor'] });
    api.mockResolvedValueOnce(page);
    expect(await loadLearners(COURSE_ID, 'old', 'late')).toMatchObject({ after: null });
    expect(api).toHaveBeenLastCalledWith(COURSE_ID, 'limit=50&status=late');
  });

  it('starts again from the first page when the page link went stale', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.cursor'] });
    api.mockResolvedValueOnce({ ok: true, data: { items: [], nextCursor: null } });
    expect(await loadLearners(COURSE_ID, 'old')).toMatchObject({ kind: 'learners', after: null });
    expect(api).toHaveBeenLastCalledWith(COURSE_ID, 'limit=50');
  });

  it('asks once when the first page itself is refused', async () => {
    api.mockResolvedValue({ ok: false, kind: 'invalid', paths: ['query.limit'] });
    expect(await loadLearners(COURSE_ID, undefined)).toMatchObject({ kind: 'problem' });
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('says a course that is gone is missing, and a refusal is a problem', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    expect(await loadLearners(COURSE_ID, undefined)).toEqual({ kind: 'missing' });
    api.mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadLearners(COURSE_ID, undefined)).toMatchObject({
      problem: { kind: 'forbidden' },
    });
  });
});

describe('the learners of one team or group', () => {
  it('are asked for with the status and the page, and the choice has its name', async () => {
    api.mockResolvedValue(page);
    expect(await loadLearners(COURSE_ID, 'n1', 'late', TEAM)).toMatchObject({
      status: 'late',
      among: NIGHT,
    });
    expect(api).toHaveBeenLastCalledWith(
      COURSE_ID,
      `limit=50&status=late&unitId=${TEAM.id}&cursor=n1`,
    );
    expect(loadAmong).toHaveBeenCalledWith(COURSE_ID, TEAM);
    await loadLearners(COURSE_ID, undefined, undefined, GROUP);
    expect(api).toHaveBeenLastCalledWith(COURSE_ID, `limit=50&groupId=${GROUP.id}`);
  });

  it('look up no name where nothing was chosen', async () => {
    api.mockResolvedValue(page);
    expect(await loadLearners(COURSE_ID, undefined)).toMatchObject({ among: null });
    expect(loadAmong).not.toHaveBeenCalled();
  });

  it('are kept to when a page link went stale', async () => {
    api.mockResolvedValueOnce({ ok: false, kind: 'invalid', paths: ['query.cursor'] });
    api.mockResolvedValueOnce(page);
    await loadLearners(COURSE_ID, 'old', 'late', TEAM);
    expect(api).toHaveBeenLastCalledWith(COURSE_ID, `limit=50&status=late&unitId=${TEAM.id}`);
  });

  it('are nobody for a team that is gone, while the course is there', async () => {
    api.mockResolvedValueOnce(GONE).mockResolvedValueOnce(page);
    expect(await loadLearners(COURSE_ID, 'n1', 'late', TEAM)).toEqual({
      kind: 'learners',
      status: 'late',
      among: { ...TEAM, gone: true },
      rows: [],
      after: null,
      next: null,
    });
  });

  it.each([
    { team: '' },
    { group: '' },
    { team: ['', TEAM.id] },
    { team: TEAM.id, group: TEAM.id },
  ])('are nobody for the address %j, which names no one team or group', async (params) => {
    api.mockImplementation(async (_id, query) =>
      /(unit|group)Id=0{8}-/.test(query) ? GONE : page,
    );
    expect(await loadLearners(COURSE_ID, undefined, undefined, amongOf(params))).toMatchObject({
      among: { gone: true },
      rows: [],
    });
  });

  it('are missing with the course, and a problem while it cannot be read', async () => {
    api.mockResolvedValue(GONE);
    expect(await loadLearners(COURSE_ID, undefined, undefined, TEAM)).toEqual({ kind: 'missing' });
    api
      .mockResolvedValueOnce(GONE)
      .mockResolvedValueOnce({ ok: false, kind: 'unavailable', reason: 'network' });
    expect(await loadLearners(COURSE_ID, undefined, undefined, TEAM)).toMatchObject({
      problem: { kind: 'unavailable' },
    });
  });
});
