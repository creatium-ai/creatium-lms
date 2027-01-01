// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { managerOfATeam, personWith } from '../../../../../../test/me';
import { callApi, type FailureCode } from '../../../../../_api/call';
import { callApiFile } from '../../../../../_api/call-file';
import { loadMe } from '../../../../../_api/me';
import { forgetClear } from '../../../../../_policies/open-policy';
import { savePolicyAction, stopPolicyAction } from '../_actions';
import { GET } from '../[policyId]/export/route';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_policies/open-policy', () => ({ forgetClear: vi.fn() }));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/call', () => ({ callApi: vi.fn() }));
vi.mock('../../../../../_api/call-file', () => ({ callApiFile: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const GIVEN = {
  ...{ title: 'Rules', content: { kind: 'text', text: 'Be kind.' } },
  ...{ mustAccept: true, publish: true },
};
const fails = (code: FailureCode, status: number, ...paths: string[]) =>
  vi
    .mocked(callApi)
    .mockResolvedValue({ ok: false, failure: { code, status, requestId: null, paths } });

beforeEach(() => vi.resetAllMocks());

describe('saving a policy', () => {
  it('sends a new one and a change to their own places', async () => {
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: { id: ID } });
    await savePolicyAction(null, { ...GIVEN, key: ID });
    await savePolicyAction(ID, { ...GIVEN, revision: 1, acceptAgain: false });
    expect(vi.mocked(callApi).mock.calls.map(([{ method, path }]) => [method, path])).toEqual([
      ['POST', '/company-policies'],
      ['PUT', `/company-policies/${ID}`],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/policies');
  });

  it('asks everybody from the next page on, and only once it is saved', async () => {
    fails('conflict', 409, 'limit');
    await savePolicyAction(null, { ...GIVEN, key: ID });
    expect(forgetClear).not.toHaveBeenCalled();
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: { id: ID } });
    await savePolicyAction(null, { ...GIVEN, key: ID });
    expect(forgetClear).toHaveBeenCalledOnce();
  });

  it('stops using one as it was shown', async () => {
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: { id: ID } });
    expect(await stopPolicyAction(ID, 3)).toEqual({ kind: 'stopped', policy: { id: ID } });
    expect(vi.mocked(callApi).mock.calls[0]?.[0]).toMatchObject({
      ...{ method: 'POST', path: `/company-policies/${ID}/stop`, body: { revision: 3 } },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/policies');
    expect(await stopPolicyAction(ID, 'x')).toMatchObject({ kind: 'refused', reason: 'failed' });
    expect(callApi).toHaveBeenCalledOnce();
  });

  it('sends nothing the API would refuse', async () => {
    const refused = { kind: 'refused', reason: 'failed', requestId: null };
    expect(await savePolicyAction('../x', { ...GIVEN, revision: 1 })).toEqual(refused);
    expect(await savePolicyAction(null, { ...GIVEN, key: ID, title: ' ' })).toEqual(refused);
    expect(callApi).not.toHaveBeenCalled();
  });

  it.each([
    ['moved', ['conflict', 409, 'body.revision']],
    ['full', ['conflict', 409, 'limit']],
    ['made_otherwise', ['conflict', 409, 'body.key']],
    ['stopped', ['conflict', 409, 'stoppedAt']],
    ['busy', ['conflict', 409]],
    ['gone', ['not_found', 404]],
    ['not_allowed', ['forbidden', 403]],
    ['unreachable', ['unreachable', 0]],
  ] as const)('says %s', async (reason, [code, status, ...paths]) => {
    fails(code, status, ...paths);
    const answer = await savePolicyAction(ID, { ...GIVEN, revision: 1 });
    expect(answer).toMatchObject({ kind: 'refused', reason });
  });
});

describe('the file of who accepted', () => {
  const get = (policyId: string) =>
    GET(new Request('http://web.test/x'), { params: Promise.resolve({ policyId }) });

  it('comes from the API as it is, and is not kept', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith('it_admin') });
    const file = new TextEncoder().encode('\ufeff"Name"\r\n');
    vi.mocked(callApiFile).mockResolvedValue({ ok: true, data: file.buffer as ArrayBuffer });
    const answer = await get(ID);
    expect(callApiFile).toHaveBeenCalledWith({
      method: 'GET',
      path: `/company-policies/${ID}/people/export`,
    });
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(file);
    expect((await get('x')).status).toBe(404);
  });

  it('is asked for by nobody who may not change the settings', async () => {
    vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: managerOfATeam() });
    expect((await get(ID)).status).toBe(403);
    expect(callApiFile).not.toHaveBeenCalled();
  });
});
