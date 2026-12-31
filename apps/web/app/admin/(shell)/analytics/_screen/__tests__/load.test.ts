import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aReportCourse, aSummary, aTeam, TEAM_ID } from '../../../../../../test/progress';
import { fetchReportCourses } from '../../../../../_api/courses';
import { fetchLearningSummary, fetchUnitProgress } from '../../../../../_api/progress';
import { loadAnalytics } from '../load';

vi.mock('../../../../../_api/courses', () => ({ fetchReportCourses: vi.fn() }));
vi.mock('../../../../../_api/progress', () => ({
  fetchLearningSummary: vi.fn(),
  fetchUnitProgress: vi.fn(),
}));

const STATE = { days: '90', team: null, show: null, q: null, after: null } as const;
const courses = { items: [aReportCourse()], nextCursor: null };
const teams = { items: [aTeam()], nextCursor: 'more' };
const FAILED = { ok: false, kind: 'error', requestId: 'r1' } as const;

beforeEach(() => {
  vi.mocked(fetchLearningSummary).mockReset().mockResolvedValue({ ok: true, data: aSummary() });
  vi.mocked(fetchUnitProgress).mockReset().mockResolvedValue({ ok: true, data: teams });
  vi.mocked(fetchReportCourses).mockReset().mockResolvedValue({ ok: true, data: courses });
});

describe('what the analytics page reads', () => {
  it('is the summary of the period, the first teams and the first courses', async () => {
    const view = await loadAnalytics(STATE);
    expect(fetchLearningSummary).toHaveBeenCalledWith('days=90');
    expect(fetchUnitProgress).toHaveBeenCalledWith('limit=5');
    expect(view.figures).toEqual({ kind: 'figures', summary: aSummary() });
    expect(view.teams).toMatchObject({ kind: 'rows', rows: teams.items, next: 'more' });
    expect(view.courses).toMatchObject({ kind: 'rows', rows: courses.items });
  });

  it('is all of one team when one is chosen', async () => {
    await loadAnalytics({ ...STATE, team: TEAM_ID });
    expect(fetchLearningSummary).toHaveBeenCalledWith(`days=90&unit=${TEAM_ID}`);
    expect(fetchUnitProgress).toHaveBeenCalledWith(`parentId=${TEAM_ID}&limit=5`);
    expect(fetchReportCourses).toHaveBeenCalledWith(`unit=${TEAM_ID}&limit=5`);
  });

  it('is one page of the list that was opened, with its search', async () => {
    const asked = { ...STATE, show: 'teams', q: 'north', after: 'abc' } as const;
    const view = await loadAnalytics(asked);
    expect(fetchUnitProgress).toHaveBeenCalledWith('q=north&cursor=abc&limit=20');
    expect(fetchReportCourses).not.toHaveBeenCalled();
    expect(view.state).toEqual(asked);

    await loadAnalytics({ ...asked, show: 'courses' });
    expect(fetchReportCourses).toHaveBeenCalledWith('search=north&cursor=abc&limit=20');
    expect(fetchUnitProgress).toHaveBeenLastCalledWith('limit=5');
  });

  it('is everyone again, and says so, when the team cannot be seen', async () => {
    vi.mocked(fetchLearningSummary).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    const view = await loadAnalytics({ ...STATE, team: TEAM_ID });
    expect(view).toMatchObject({ teamGone: true, state: { team: null } });
    expect(fetchLearningSummary).toHaveBeenLastCalledWith('days=90');
  });

  it('drops the child-team search when its parent can no longer be seen', async () => {
    vi.mocked(fetchLearningSummary).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    vi.mocked(fetchUnitProgress).mockImplementation(async (query) => {
      const narrowed = new URLSearchParams(query);
      return {
        ok: true,
        data:
          narrowed.has('parentId') || narrowed.has('q') ? { items: [], nextCursor: null } : teams,
      };
    });
    const view = await loadAnalytics({
      ...STATE,
      show: 'teams',
      team: TEAM_ID,
      q: 'archived child',
      after: 'old-cursor',
    });
    expect(view).toMatchObject({
      teamGone: true,
      state: { show: 'teams', team: null, q: null, after: null },
      teams: { kind: 'rows', rows: teams.items },
    });
    expect(fetchUnitProgress).toHaveBeenLastCalledWith('limit=20');
  });

  it('keeps a course-title search when the chosen team can no longer be seen', async () => {
    vi.mocked(fetchLearningSummary).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
    const view = await loadAnalytics({
      ...STATE,
      show: 'courses',
      team: TEAM_ID,
      q: 'price',
      after: 'old-cursor',
    });
    expect(view.state).toMatchObject({ show: 'courses', team: null, q: 'price', after: null });
    expect(fetchReportCourses).toHaveBeenLastCalledWith('search=price&limit=20');
  });

  it('keeps what could be read when another part fails', async () => {
    vi.mocked(fetchLearningSummary).mockResolvedValueOnce(FAILED);
    const one = await loadAnalytics(STATE);
    expect(one.figures).toEqual({ kind: 'problem', problem: { kind: 'error', requestId: 'r1' } });
    expect([one.teams.kind, one.courses?.kind]).toEqual(['rows', 'rows']);

    vi.mocked(fetchUnitProgress).mockResolvedValueOnce(FAILED);
    vi.mocked(fetchReportCourses).mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    const other = await loadAnalytics(STATE);
    expect(other.figures.kind).toBe('figures');
    expect([other.teams.kind, other.courses?.kind]).toEqual(['problem', 'problem']);
  });

  it('starts at the first page again when the page link went stale', async () => {
    vi.mocked(fetchReportCourses).mockResolvedValueOnce({
      ok: false,
      kind: 'invalid',
      paths: ['query.cursor'],
    });
    const view = await loadAnalytics({ ...STATE, show: 'courses', after: 'old' });
    expect(view.state.after).toBeNull();
    expect(view.courses).toMatchObject({ kind: 'rows', recovered: true });
  });
});
