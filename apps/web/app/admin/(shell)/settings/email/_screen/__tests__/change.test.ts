import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request, resetRequest } from '../../../../../../../test/next-headers';
import { ACCESS_TOKEN_COOKIE } from '../../../../../../_auth/session';
import { runMailAction } from '../change';

vi.mock(
  'next/headers',
  async () => (await import('../../../../../../../test/next-headers')).headersMock,
);
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ revalidatePath }));

const API = 'https://api.example.org/admin/mail';
const fields = {
  host: 'smtp.example.org',
  port: 465,
  secure: true,
  username: 'someone',
  fromName: 'Courses',
  fromAddress: 'courses@example.org',
};
const body = { ...fields, password: 'for the test' };
const saved = { source: 'saved', settings: { ...fields, hasPassword: true } };
const send = vi.fn<typeof fetch>();
function answer(data: unknown, status = 200) {
  send.mockResolvedValueOnce(Response.json(data, { status }));
}
function refuse(status: number, code: string, path?: string) {
  answer({ error: { code, details: path ? [{ path }] : [] } }, status);
}

beforeEach(() => {
  resetRequest();
  request.cookies[ACCESS_TOKEN_COOKIE] = 'test-session';
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', send);
  vi.resetAllMocks();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('email changes', () => {
  it('saves the fields and returns only the saved view, then removes it', async () => {
    answer(saved);
    expect(await runMailAction({ do: 'save', body })).toEqual({ kind: 'saved', settings: saved });
    expect(send).toHaveBeenCalledWith(API, expect.objectContaining({ method: 'PUT' }));
    expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual(body);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/email');
    expect(revalidatePath).toHaveBeenCalledWith('/admin/people');
    answer({ source: 'none' });
    expect(await runMailAction({ do: 'remove' })).toEqual({
      kind: 'saved',
      settings: { source: 'none' },
    });
    expect(send).toHaveBeenCalledWith(
      API,
      expect.objectContaining({ method: 'DELETE', body: undefined }),
    );
  });

  it('tests the supplied settings without changing them or accepting a recipient', async () => {
    answer({ result: 'sign_in_refused' });
    expect(await runMailAction({ do: 'test', body: fields })).toEqual({
      kind: 'tested',
      result: 'sign_in_refused',
    });
    expect(send).toHaveBeenCalledWith(`${API}/test`, expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual(fields);
    expect(revalidatePath).not.toHaveBeenCalled();
    const addressed = { ...body, to: 'someone-else@example.org' };
    expect(await runMailAction({ do: 'test', body: addressed })).toMatchObject({ kind: 'invalid' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('says which settings were on screen, with a save, a removal and a test', async () => {
    const savedAt = '2026-05-04T09:00:00.000Z';
    answer(saved);
    await runMailAction({ do: 'save', body, savedAt });
    answer({ result: 'ok' });
    await runMailAction({ do: 'test', body, savedAt: 'none' });
    answer({ source: 'none' });
    await runMailAction({ do: 'remove', savedAt });
    const at = encodeURIComponent(savedAt);
    expect(send.mock.calls.map(([url]) => String(url))).toEqual([
      `${API}?savedAt=${at}`,
      `${API}/test?savedAt=none`,
      `${API}?savedAt=${at}`,
    ]);
  });

  it.each([{ do: 'save', body }, { do: 'test', body: fields }, { do: 'remove' }] as const)(
    'reads the newer settings when $do is refused for them',
    async (input) => {
      refuse(409, 'conflict', 'savedAt');
      answer(saved);
      expect(await runMailAction(input)).toEqual({ kind: 'changed_meanwhile', now: saved });
      expect(send.mock.calls[1]?.[1]).toMatchObject({ method: 'GET' });
      refuse(409, 'conflict', 'savedAt');
      refuse(500, 'internal');
      expect(await runMailAction(input)).toEqual({ kind: 'changed_meanwhile', now: null });
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it('marks invalid fields from both local validation and the API', async () => {
    expect(await runMailAction({ do: 'save', body: { ...body, port: 0 } })).toEqual({
      kind: 'invalid',
      fields: ['port'],
    });
    expect(send).not.toHaveBeenCalled();
    refuse(400, 'validation_failed', 'body.password');
    expect(await runMailAction({ do: 'save', body: fields })).toEqual({
      kind: 'invalid',
      fields: ['password'],
    });
  });

  it.each([
    [403, 'forbidden', undefined, 'refused'],
    [429, 'too_many_requests', undefined, 'too_many'],
    [409, 'conflict', 'server', 'server'],
    [409, 'conflict', 'CONNECTOR_SECRETS_KEY', 'install_key'],
  ] as const)('reports %s %s %s in plain terms', async (status, code, path, kind) => {
    refuse(status, code, path);
    expect(await runMailAction({ do: 'test', body })).toEqual({ kind });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    [{ do: 'save', body }, 'unreachable'],
    [{ do: 'remove' }, 'unreachable'],
    [{ do: 'test', body }, 'test_unreachable'],
  ] as const)('tells a lost answer to %o from a no', async (input, kind) => {
    send.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect(await runMailAction(input)).toEqual({ kind });
    refuse(500, 'internal');
    expect(await runMailAction(input)).toEqual({ kind: 'failed' });
  });
});
