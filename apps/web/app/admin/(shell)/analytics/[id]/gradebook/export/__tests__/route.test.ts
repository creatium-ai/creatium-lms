// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../../../test/courses';
import { managerOfATeam, personWith } from '../../../../../../../../test/me';
import { fetchGradebookCsv } from '../../../../../../../_api/course-grades';
import { loadMe, type Me } from '../../../../../../../_api/me';
import { GET } from '../route';

vi.mock('../../../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../../../_api/course-grades', () => ({ fetchGradebookCsv: vi.fn() }));

const api = vi.mocked(fetchGradebookCsv);
const bytes = new TextEncoder().encode('\ufeff"Name","Quiz"\r\n"Zoë","80%"\r\n');

function download(me: Me, id = COURSE_ID) {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me });
  const path = `/admin/analytics/${id}/gradebook/export?q=sample&after=cursor`;
  return GET(new Request(`http://web.test${path}`), { params: Promise.resolve({ id }) });
}

async function expectNoFile(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.has('content-disposition')).toBe(false);
  expect(await response.text()).toBe('');
}

beforeEach(() => {
  api.mockReset().mockResolvedValue({ ok: true, data: bytes.buffer as ArrayBuffer });
});

describe('gradebook CSV download', () => {
  it.each([
    ['admin', personWith('admin')],
    ['team manager', managerOfATeam()],
  ] as const)('returns the full API file without page filters for the %s', async (_, me) => {
    const response = await download(me);
    expect(api.mock.calls).toEqual([[COURSE_ID]]);
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'cache-control': 'no-store',
      'content-disposition': 'attachment; filename="gradebook.csv"',
      'content-type': 'text/csv; charset=utf-8',
      'x-content-type-options': 'nosniff',
    });
  });

  it.each([
    ['learner', personWith()],
    ['author', personWith('author')],
  ] as const)('refuses the %s before reading grades', async (_, me) => {
    await expectNoFile(await download(me), 403);
    expect(api).not.toHaveBeenCalled();
  });

  it('does not ask for grades with a malformed course ID', async () => {
    await expectNoFile(await download(managerOfATeam(), 'invalid'), 404);
    expect(api).not.toHaveBeenCalled();
  });

  it.each([
    ['query_too_broad', 400, 400],
    ['not_found', 404, 404],
    ['unreachable', 0, 502],
  ] as const)('returns no file for %s', async (code, status, expected) => {
    api.mockResolvedValue({ ok: false, failure: { code, status, requestId: null } });
    await expectNoFile(await download(managerOfATeam()), expected);
    expect(api.mock.calls).toEqual([[COURSE_ID]]);
  });
});
