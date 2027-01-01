// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../../test/me';
import { aReportCourse, aSummary, aTeam, TEAM_ID } from '../../../../../../test/progress';
import { fetchReportCourses } from '../../../../../_api/courses';
import { loadMe, type MeResult } from '../../../../../_api/me';
import { fetchLearningSummary, fetchUnitProgress } from '../../../../../_api/progress';
import { GET } from '../route';

vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({ fetchReportCourses: vi.fn() }));
vi.mock('../../../../../_api/progress', () => ({
  fetchLearningSummary: vi.fn(),
  fetchUnitProgress: vi.fn(),
}));

const OTHER_TEAM = '7d1f0a52-3c64-4b8e-9f10-2a3b4c5d6e7f';
const get = (query = '') => GET(new Request(`http://web.test/admin/analytics/export${query}`));
const linesOf = async (response: Response) => (await response.text()).trimEnd().split('\r\n');
const FORBIDDEN = { ok: false, kind: 'forbidden' } as const;
const page = <T>(item: T, nextCursor: string | null) => ({
  ok: true as const,
  data: { items: [item], nextCursor },
});

/** Someone who manages one team and nothing across the organisation. */
function teamManager(): MeResult {
  const admin = signedInAs('admin');
  if (admin.kind !== 'ok') {
    throw new Error('not signed in');
  }
  const held = { orgUnitId: TEAM_ID, role: 'manager', permissions: ['progress.read'] } as const;
  const me = { ...admin.me, roles: [], permissions: [], unitRoles: [held] };
  return { kind: 'ok', me } as unknown as MeResult;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
  vi.mocked(fetchLearningSummary).mockResolvedValue({ ok: true, data: aSummary() });
  vi.mocked(fetchUnitProgress).mockResolvedValue({
    ok: true,
    data: { items: [aTeam({ name: '=HYPERLINK("x")' })], nextCursor: null },
  });
  vi.mocked(fetchReportCourses).mockResolvedValue({
    ok: true,
    data: { items: [aReportCourse()], nextCursor: null },
  });
});

describe('the exported file', () => {
  it('holds the page: the period, the one before, teams, courses and days', async () => {
    const response = await get();
    expect(response.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Content-Disposition')).toBe(
      'attachment; filename="learning-30-days-2026-12-22.csv"',
    );
    expect(await linesOf(response)).toEqual([
      '"Counted","Name","Enrolled","Completed","Completion rate (%)"',
      '"Last 30 days, including enrollments removed since","All teams",3912,97,',
      '"The 30 days before, including enrollments removed since","All teams",3000,100,',
      '"Now, without removed enrollments, deactivated people and unpublished courses","All teams",122,60,49',
      `"Now, by team at the top","'=HYPERLINK(""x"")",40,30,75`,
      '"Now, by course","Handling price objections",50,42,84',
      '"By day","24 hours to 2026-12-21 10:00 UTC",3900,90,',
      '"By day","24 hours to 2026-12-22 10:00 UTC",12,7,',
    ]);
  });

  it('is byte for byte what it was before Export had a menu', async () => {
    const response = await get('?days=30');
    const bytes = new Uint8Array(await response.arrayBuffer());
    const lines = [
      '"Counted","Name","Enrolled","Completed","Completion rate (%)"',
      '"Last 30 days, including enrollments removed since","All teams",3912,97,',
      '"The 30 days before, including enrollments removed since","All teams",3000,100,',
      '"Now, without removed enrollments, deactivated people and unpublished courses","All teams",122,60,49',
      `"Now, by team at the top","'=HYPERLINK(""x"")",40,30,75`,
      '"Now, by course","Handling price objections",50,42,84',
      '"By day","24 hours to 2026-12-21 10:00 UTC",3900,90,',
      '"By day","24 hours to 2026-12-22 10:00 UTC",12,7,',
    ];
    expect(bytes).toEqual(new TextEncoder().encode(`\ufeff${lines.join('\r\n')}\r\n`));
  });

  it.each([
    ['the first of two teams', `?team=${TEAM_ID}&team=${OTHER_TEAM}`, TEAM_ID],
    ['all teams when the first is empty', `?team=&team=${TEAM_ID}`, null],
    ['all teams when the only one is empty', '?team=', null],
  ])('counts what the page counts with the same address: %s', async (_what, query, team) => {
    await get(query);
    const asked = String(vi.mocked(fetchLearningSummary).mock.calls[0]?.[0]);
    expect(new URLSearchParams(asked).get('unit')).toBe(team);
  });

  it('holds every team, not only the first page', async () => {
    vi.mocked(fetchUnitProgress)
      .mockResolvedValueOnce(
        page(aTeam({ id: '0f4fc7c9-2c39-49c9-813a-b862715fd6d8', name: 'One' }), 'next'),
      )
      .mockResolvedValueOnce(page(aTeam({ id: OTHER_TEAM, name: 'Two' }), null));
    const data = aSummary({ unit: { id: TEAM_ID, name: 'Sales' } });
    vi.mocked(fetchLearningSummary).mockResolvedValue({ ok: true, data });
    const text = await (await get(`?days=7&team=${TEAM_ID}`)).text();
    expect(text).toContain('"One"');
    expect(text).toContain('"Two"');
    expect(text).toContain('"Now, by team right under it"');
    expect(fetchUnitProgress).toHaveBeenLastCalledWith(`parentId=${TEAM_ID}&cursor=next&limit=100`);
    expect(fetchLearningSummary).toHaveBeenCalledWith(`days=7&unit=${TEAM_ID}`);
  });

  it('keeps distinct courses with the same title and checks team IDs separately', async () => {
    vi.mocked(fetchReportCourses)
      .mockResolvedValueOnce(page(aReportCourse({ id: TEAM_ID, title: 'Welcome' }), 'next'))
      .mockResolvedValueOnce(page(aReportCourse({ title: 'Welcome' }), null));
    const response = await get();
    expect(response.status).toBe(200);
    expect((await linesOf(response)).filter((line) => line.includes('"Welcome"'))).toHaveLength(2);
  });

  it('has the courses for a manager of some teams too, and says whose numbers they are', async () => {
    vi.mocked(loadMe).mockResolvedValue(teamManager());
    const data = aSummary({ covers: { units: [TEAM_ID] } });
    vi.mocked(fetchLearningSummary).mockResolvedValue({ ok: true, data });
    const text = await (await get()).text();
    expect(text).toContain('"Your teams"');
    expect(text).not.toContain('All teams');
    expect(text).toContain('"Now, by course","Handling price objections"');
  });
});

describe('an export that cannot be made', () => {
  it.each(['team', 'course'])('refuses a %s renamed into a later page', async (kind) => {
    if (kind === 'team') {
      vi.mocked(fetchUnitProgress)
        .mockResolvedValueOnce(page(aTeam({ id: OTHER_TEAM, name: 'A' }), 'next'))
        .mockResolvedValueOnce(page(aTeam({ id: OTHER_TEAM, name: 'Z' }), null));
    } else {
      vi.mocked(fetchReportCourses)
        .mockResolvedValueOnce(page(aReportCourse({ title: 'A' }), 'next'))
        .mockResolvedValueOnce(page(aReportCourse({ title: 'Z' }), null));
    }
    const response = await get(`?days=7&team=${TEAM_ID}`);
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe(
      `/admin/analytics?days=7&team=${TEAM_ID}&export=failed`,
    );
    expect(response.headers.has('Content-Disposition')).toBe(false);
    expect(await response.text()).toBe('');
  });

  it.each([fetchLearningSummary, fetchUnitProgress, fetchReportCourses])(
    'goes back to the same page and says so, never a file with a part missing',
    async (read) => {
      vi.mocked(read).mockResolvedValue(FORBIDDEN);
      const response = await get(`?team=${TEAM_ID}`);
      expect(response.status).toBe(303);
      expect(response.headers.get('Location')).toBe(
        `/admin/analytics?days=30&team=${TEAM_ID}&export=failed`,
      );
    },
  );

  it('reads nothing for someone who may not open the page', async () => {
    vi.mocked(loadMe).mockResolvedValue(signedInAs('author'));
    const response = await get();
    expect(response.headers.get('Location')).toBe('/admin/analytics');
    expect(fetchLearningSummary).not.toHaveBeenCalled();
  });
});
