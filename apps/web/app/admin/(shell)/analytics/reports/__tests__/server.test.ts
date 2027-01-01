// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { managerOfATeam, personWith } from '../../../../../../test/me';
import { callApi, type FailureCode } from '../../../../../_api/call';
import { callApiFile } from '../../../../../_api/call-file';
import { loadMe } from '../../../../../_api/me';
import { deleteReportAction, emailReportAction, saveReportAction } from '../_actions';
import { GET as exportFile } from '../[reportId]/export/route';
import { GET as findCourses } from '../courses/route';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/call', () => ({ callApi: vi.fn() }));
vi.mock('../../../../../_api/call-file', () => ({ callApiFile: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const GIVEN = {
  ...{ name: 'Who is late', status: 'late', shared: false, fields: ['name'] },
  ...{ unitId: null, groupId: null, courseId: null },
};
const fails = (code: FailureCode, status: number, ...paths: string[]) =>
  vi
    .mocked(callApi)
    .mockResolvedValue({ ok: false, failure: { code, status, requestId: null, paths } });
const asked = () => vi.mocked(callApi).mock.calls.map(([{ method, path }]) => [method, path]);

beforeEach(() => vi.resetAllMocks());

describe('saving and deleting a report', () => {
  it('sends each to its own place', async () => {
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: { id: ID } });
    await saveReportAction(null, { ...GIVEN, key: ID });
    await saveReportAction(ID, { ...GIVEN, revision: 1 });
    await deleteReportAction(ID, 1);
    await emailReportAction(ID, 'week');
    expect(asked()).toEqual([
      ['POST', '/me/saved-reports'],
      ['PUT', `/me/saved-reports/${ID}`],
      ['DELETE', `/me/saved-reports/${ID}`],
      ['PUT', `/me/saved-reports/${ID}/email`],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/analytics/reports', 'layout');
  });

  it('sends nothing the API would refuse', async () => {
    const refused = { kind: 'refused', reason: 'failed', requestId: null };
    expect(await saveReportAction('../x', { ...GIVEN, revision: 1 })).toEqual(refused);
    expect(await saveReportAction(null, { ...GIVEN, key: ID, fields: [] })).toEqual(refused);
    expect(await deleteReportAction(ID, 'x')).toEqual(refused);
    expect(await emailReportAction(ID, 'day')).toEqual(refused);
    expect(callApi).not.toHaveBeenCalled();
  });

  it.each([
    ['moved', ['conflict', 409, 'body.revision']],
    ['full', ['conflict', 409, 'limit']],
    ['full_shared', ['conflict', 409, 'sharedLimit']],
    ['full_emails', ['conflict', 409, 'emailLimit']],
    ['no_such_choice', ['conflict', 409, 'choice']],
    ['busy', ['conflict', 409]],
    ['gone', ['not_found', 404]],
    ['not_allowed', ['forbidden', 403]],
    ['unreachable', ['unreachable', 0]],
  ] as const)('says %s', async (reason, [code, status, ...paths]) => {
    fails(code, status, ...paths);
    const answer = await saveReportAction(ID, { ...GIVEN, revision: 1 });
    expect(answer).toMatchObject({ kind: 'refused', reason });
  });
});

describe('the file of a report', () => {
  const get = (reportId: string) =>
    exportFile(new Request('http://web.test/x'), { params: Promise.resolve({ reportId }) });

  it('is given to a manager of one team as the API sent it', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: managerOfATeam() });
    const data = new TextEncoder().encode('"Name"\r\n').buffer as ArrayBuffer;
    vi.mocked(callApiFile).mockResolvedValue({ ok: true, data });
    const answer = await get(ID);
    expect(callApiFile).toHaveBeenCalledWith({
      method: 'GET',
      path: `/saved-reports/${ID}/export`,
    });
    expect(await answer.text()).toBe('"Name"\r\n');
    expect((await get('x')).status).toBe(404);
  });

  it('is asked for by nobody who reads no progress', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith('author') });
    expect((await get(ID)).status).toBe(403);
    expect(callApiFile).not.toHaveBeenCalled();
  });
});

describe('the courses to choose from', () => {
  const find = async (query: string) =>
    (await findCourses(new Request(`http://web.test/x?${query}`))).json();

  it('are those the person may report on, by what was typed', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: managerOfATeam() });
    const course = { id: ID, title: 'Fire safety', published: true };
    vi.mocked(callApi).mockResolvedValue({
      ok: true,
      data: { items: [course], nextCursor: 'c2' },
    });
    expect(await find('q=fire&after=c1')).toEqual({
      kind: 'found',
      courses: [{ id: ID, title: 'Fire safety' }],
      next: 'c2',
    });
    expect(asked()).toEqual([['GET', '/progress/courses?search=fire&cursor=c1']]);
  });
});
