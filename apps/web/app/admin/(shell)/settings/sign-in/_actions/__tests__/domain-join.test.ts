// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveDomainJoin } from '../domain-join';
import { fetchDomainJoin } from '../../../../../../_api/domain-join';

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('../../../../../../_auth/session', () => ({
  getAccessToken: async () => 'session',
  isRenewalPending: async () => false,
  apiBaseUrl: () => 'https://api.example.org',
}));
vi.mock('../../../../../../_lms/open-lms', () => ({
  companyHeaders: async () => ({ 'x-lms-company': 'north', 'x-lms-page-company': 'north' }),
}));
const save = { enabled: true, domains: ['example.org'], version: 0 };
const settings = { ...save, version: 1, available: true, proof: 'lms-join=' + 'a'.repeat(64) };
const send = vi.fn<typeof fetch>();

afterEach(() => {
  send.mockReset();
  revalidatePath.mockClear();
  vi.unstubAllGlobals();
});

describe('saving work email settings', () => {
  it('reads and updates only the LMS of the current page, sending the version shown', async () => {
    vi.stubGlobal('fetch', send);
    send.mockImplementation(async () => Response.json(settings));
    expect(await fetchDomainJoin()).toEqual({ ok: true, data: settings });
    expect(await saveDomainJoin(save)).toEqual({ kind: 'saved', settings });
    const [get, patch] = send.mock.calls;
    expect(get?.[1]?.method).toBe('GET');
    expect(patch?.[1]?.method).toBe('PATCH');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual(save);
    for (const [url, request] of send.mock.calls) {
      expect(url).toBe('https://api.example.org/admin/domain-join');
      expect(request?.headers).toMatchObject({
        authorization: 'Bearer session',
        'x-lms-company': 'north',
        'x-lms-page-company': 'north',
      });
    }
    expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/sign-in');
  });

  it.each([
    { ...save, company: 'other' },
    { ...save, domains: [] },
    { ...save, domains: Array(11).fill('example.org') },
  ])('does not send an invalid change', async (input) => {
    vi.stubGlobal('fetch', send);
    expect(await saveDomainJoin(input)).toEqual({ kind: 'invalid' });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'validation_failed', 'body.dns', 'dns'],
    [400, 'validation_failed', 'body.domains.0', 'invalid'],
    [409, 'conflict', 'body.domains', 'claimed'],
    [409, 'conflict', 'body.version', 'conflict'],
    [429, 'too_many_requests', '', 'wait'],
    [403, 'forbidden', '', 'failed'],
  ] as const)('shows the reason for %s %s %s', async (status, code, path, kind) => {
    vi.stubGlobal('fetch', send);
    send.mockResolvedValue(Response.json({ error: { code, details: [{ path }] } }, { status }));
    expect(await saveDomainJoin(save)).toEqual({ kind });
  });
});
