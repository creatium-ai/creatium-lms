// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebsiteBrandAnswer, WebsitePictures } from '@open-lms/contracts';
import { callApi } from '../../../../../_api/call';
import { POST as colors } from '../../../../../admin-api/website-brand/route';
import { POST as pictures } from '../../../../../admin-api/website-pictures/route';
import { suggestBrand, suggestPictures } from '../website';

vi.mock('../../../../../_api/call', () => ({ callApi: vi.fn() }));
const address = 'sample.example';
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', async (path: string, options: RequestInit) => {
    const route = path === '/admin-api/website-brand' ? colors : pictures;
    const request = new Request(new URL(path, 'https://lms.example'), options);
    request.headers.set('sec-fetch-site', 'same-origin');
    return route(request, { params: Promise.resolve({}) });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('company website suggestions', () => {
  it.each([
    null,
    {},
    { address: '  ' },
    { address: 'x'.repeat(301) },
    { address, organisationId: 'other' },
  ])('refuses invalid input before making either request', async (input) => {
    expect(await suggestBrand(input)).toEqual({ kind: 'invalid' });
    expect(await suggestPictures(input)).toEqual({ kind: 'invalid' });
    expect(callApi).not.toHaveBeenCalled();
  });
  it('returns a color proposal separately from pictures and never saves it', async () => {
    const value = { brand: null };
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: value });
    expect(await suggestBrand({ address: '  sample.example ' })).toEqual({ kind: 'ready', value });
    expect(callApi).toHaveBeenCalledExactlyOnceWith({
      path: '/admin/brand/website',
      method: 'POST',
      body: { address },
      shape: WebsiteBrandAnswer,
      timeoutMs: 25_000,
      signal: expect.any(AbortSignal),
    });
  });
  it('passes a canceled search through both admin routes', async () => {
    const caller = new AbortController();
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: { brand: null } });
    await Promise.all([
      suggestBrand({ address }, caller.signal),
      suggestPictures({ address }, caller.signal),
    ]);
    const signals = vi.mocked(callApi).mock.calls.map(([call]) => call.signal?.aborted);
    expect(signals).toEqual([false, false]);
    caller.abort();
    expect(vi.mocked(callApi).mock.calls.map(([call]) => call.signal?.aborted)).toEqual([
      true,
      true,
    ]);
  });
  it('refuses cross-site searches before contacting the API', async () => {
    const request = new Request('https://lms.example/admin-api/website-pictures', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
      body: JSON.stringify({ address }),
    });
    const response = await pictures(request, { params: Promise.resolve({}) });
    expect(response.status).toBe(403);
    expect(callApi).not.toHaveBeenCalled();
  });
  it.each(['company_changed', 'company_closed', 'deactivated'] as const)(
    'preserves the account state %s instead of blaming the website',
    async (code) => {
      vi.mocked(callApi).mockResolvedValue({
        ok: false,
        failure: { code, status: code === 'company_changed' ? 409 : 403, requestId: 'fixture' },
      });
      expect(await suggestPictures({ address })).toEqual({ kind: code });
    },
  );
  it('only reads pictures on request', async () => {
    const value = { logos: [], photos: [] };
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: value });
    expect(await suggestPictures({ address })).toEqual({ kind: 'ready', value });
    expect(callApi).toHaveBeenCalledExactlyOnceWith({
      path: '/admin/brand/website/pictures',
      method: 'POST',
      body: { address },
      shape: WebsitePictures,
      timeoutMs: 25_000,
      signal: expect.any(AbortSignal),
    });
  });
  it.each([
    [400, 'invalid'],
    [422, 'invalid'],
    [401, 'signed_out'],
    [403, 'refused'],
    [429, 'busy'],
    [503, 'failed'],
  ] as const)('turns status %i into a safe reply', async (status, kind) => {
    vi.mocked(callApi).mockResolvedValue({
      ok: false,
      failure: { status, code: 'validation_failed', requestId: 'fixture' },
    });
    expect(await suggestBrand({ address })).toEqual({ kind });
  });
});
