// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../test/courses';
import { managerOfATeam, personWith } from '../../../../../../../test/me';
import { fetchLearnersCsv } from '../../../../../../_api/courses';
import { loadMe, type Me } from '../../../../../../_api/me';
import { statusOf } from '../../../../courses/_learners/learner-filter';
import { GET } from '../route';

vi.mock('../../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../../_api/courses', () => ({ fetchLearnersCsv: vi.fn() }));

const api = vi.mocked(fetchLearnersCsv);
const signIn = (me: Me) => vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
const get = (query = '', id = COURSE_ID) =>
  GET(new Request(`http://web.test/admin/analytics/${id}/export${query}`), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  signIn(managerOfATeam());
  const data = new TextEncoder().encode('\ufeff"Name"\r\n').buffer as ArrayBuffer;
  api.mockResolvedValue({ ok: true, data });
});

describe('the learners of a course as a file', () => {
  it('is the bytes the API sent, to be saved and never kept by a cache', async () => {
    const response = await get();
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new TextEncoder().encode('\ufeff"Name"\r\n'),
    );
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'cache-control': 'no-store',
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="learners.csv"',
    });
  });

  it('is asked for with the filter of the page, and with no page of the list', async () => {
    await get('?status=late&after=c1&course=x');
    await get('?status=overdue');
    expect(api.mock.calls).toEqual([
      [COURSE_ID, { status: 'late' }],
      [COURSE_ID, { status: 'all' }],
    ]);
  });

  it('passes the requested columns with the filters, leaving out the page', async () => {
    await get(`?group=${COURSE_ID}&status=late&after=c9&fields=name%2CtimeSpentSeconds`);
    expect(api).toHaveBeenCalledWith(COURSE_ID, {
      status: 'late',
      groupId: COURSE_ID,
      fields: ['name', 'timeSpentSeconds'],
    });
  });

  it.each(['fields=', 'fields=name&fields=score', 'fields=unknown'])(
    'refuses %s without downloading the default columns',
    async (query) => {
      expect((await get(`?${query}`)).status).toBe(400);
      expect(api).not.toHaveBeenCalled();
    },
  );

  it('is asked for with the one team or group of the page', async () => {
    await get(`?status=late&team=${COURSE_ID}`);
    await get(`?group=${COURSE_ID}`);
    expect(api.mock.calls).toEqual([
      [COURSE_ID, { status: 'late', unitId: COURSE_ID }],
      [COURSE_ID, { status: 'all', groupId: COURSE_ID }],
    ]);
  });

  it('is never everyone for an address whose team or group was cut short', async () => {
    await get(`?team=${COURSE_ID.slice(0, 20)}`);
    await get('?group=x');
    const nobodys = '00000000-0000-0000-0000-000000000000';
    expect(api.mock.calls).toEqual([
      [COURSE_ID, { status: 'all', unitId: nobodys }],
      [COURSE_ID, { status: 'all', groupId: nobodys }],
    ]);
  });

  it.each([
    ['?team=', 'unitId'],
    ['?group=', 'groupId'],
    [`?team=&team=${COURSE_ID}`, 'unitId'],
    [`?group=${COURSE_ID}&group=${COURSE_ID}`, 'groupId'],
    [`?team=${COURSE_ID}&group=${COURSE_ID}`, 'unitId'],
    [`?team=&group=${COURSE_ID}`, 'unitId'],
  ])('is of nobody for %s, which names no one team or group', async (query, name) => {
    await get(query);
    const nobodys = '00000000-0000-0000-0000-000000000000';
    expect(api.mock.calls).toEqual([[COURSE_ID, { status: 'all', [name]: nobodys }]]);
  });

  it('reads a status that is there twice as the page does', async () => {
    const twice = '?status=late&status=finished';
    await get(twice);
    expect(api.mock.calls).toEqual([[COURSE_ID, { status: statusOf(['late', 'finished']) }]]);
  });

  it('is refused, unread, to someone who may not open the page', async () => {
    signIn(personWith('author'));
    expect((await get()).status).toBe(403);
    expect(api).not.toHaveBeenCalled();
  });

  it('is not there for an address that is no course, unread', async () => {
    expect((await get('', 'nothing')).status).toBe(404);
    expect(api).not.toHaveBeenCalled();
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
