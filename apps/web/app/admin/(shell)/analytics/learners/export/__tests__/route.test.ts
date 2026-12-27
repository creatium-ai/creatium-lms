// @vitest-environment node
import { ROLES } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { managerOfATeam, personWith } from '../../../../../../../test/me';
import { TEAM_ID } from '../../../../../../../test/progress';
import { loadMe, type Me } from '../../../../../../_api/me';
import { fetchAllLearnersCsv, fetchLearningSummary } from '../../../../../../_api/progress';
import { paramsOf } from '../../../../../_list/search-state';
import { parseAnalyticsState } from '../../../_screen/address';
import { GET as getTotals } from '../../../export/route';
import { GET } from '../route';

vi.mock('../../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../../_api/courses', () => ({
  fetchReportCourses: async () => ({ ok: false }),
}));
vi.mock('../../../../../../_api/progress', () => ({
  fetchAllLearnersCsv: vi.fn(),
  fetchLearningSummary: vi.fn(async () => ({ ok: false })),
  fetchUnitProgress: async () => ({ ok: false }),
}));

const api = vi.mocked(fetchAllLearnersCsv);
const signIn = (me: Me) => vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
const asked = (query = '') =>
  new Request(`http://web.test/admin/analytics/learners/export${query}`);
const get = (query?: string) => GET(asked(query));
const OTHER_TEAM = '99999999-9999-4999-8999-999999999909';
const FILE = '\ufeff"Name"\r\n';

beforeEach(() => {
  vi.clearAllMocks();
  signIn(managerOfATeam());
  api.mockResolvedValue({
    ok: true,
    data: new TextEncoder().encode(FILE).buffer as ArrayBuffer,
  });
});

describe('the learners of every course as a file', () => {
  it('is the bytes the API sent, to be saved and never kept by a cache', async () => {
    const response = await get();
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new TextEncoder().encode(FILE));
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'cache-control': 'no-store',
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="learners.csv"',
    });
  });

  it('is asked for with the filter and the team, and not with the period', async () => {
    await get(`?status=late&team=${TEAM_ID}&days=7`);
    await get();
    expect(api.mock.calls).toEqual([[{ status: 'late', unit: TEAM_ID }], [{ status: 'all' }]]);
  });

  it('gives no file for a filter it cannot read', async () => {
    expect((await get('?status=overdue')).status).toBe(404);
    expect(api).not.toHaveBeenCalled();
  });

  it.each([
    ['no team', '', null],
    ['an empty one', '?team=', null],
    ['no id', '?team=sales', null],
    ['one', `?team=${TEAM_ID}`, TEAM_ID],
    ['one in capitals', `?team=${TEAM_ID.toUpperCase()}`, TEAM_ID],
    ['two', `?team=${TEAM_ID}&team=${OTHER_TEAM}`, TEAM_ID],
    ['an empty one first', `?team=&team=${TEAM_ID}`, null],
  ])('is of the team the page and the totals show: %s', async (_what, query, team) => {
    const params = paramsOf(new URL(asked(query).url).searchParams);
    expect(parseAnalyticsState(params).team).toBe(team);
    expect((await get(query)).status).toBe(200);
    expect(api).toHaveBeenCalledWith({ status: 'all', ...(team === null ? {} : { unit: team }) });
    await getTotals(asked(query));
    expect(vi.mocked(fetchLearningSummary)).toHaveBeenCalledWith(
      team === null ? 'days=30' : `days=30&unit=${team}`,
    );
  });

  // Whoever has the menu gets both kinds of file, or neither: one permission opens them.
  it.each(ROLES)('is given to the same people as the totals (%s)', async (role) => {
    signIn(personWith(role));
    const mayOpen = personWith(role).permissions.includes('progress.read');
    expect((await get()).status).toBe(mayOpen ? 200 : 403);
    // The totals go back to the page: to say the file failed, or that the page is closed.
    const totals = await getTotals(asked());
    expect(totals.headers.get('Location')).toBe(
      mayOpen ? '/admin/analytics?days=30&export=failed' : '/admin/analytics',
    );
  });

  it.each([
    ['query_too_broad', 400, 400],
    ['not_found', 404, 404],
    ['unreachable', 0, 502],
  ] as const)('says %s (%i) as %i and nothing else', async (code, status, answered) => {
    api.mockResolvedValue({ ok: false, failure: { code, status, requestId: null } });
    const response = await get();
    expect([response.status, await response.text()]).toEqual([answered, '']);
  });
});
