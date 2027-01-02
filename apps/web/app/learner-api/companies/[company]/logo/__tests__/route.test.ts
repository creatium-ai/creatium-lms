// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '../route';

const send = vi.fn<typeof fetch>();
const logo = (company: string, site = 'same-origin') =>
  GET(
    new Request('https://lms.example.org/learner-api/companies/north-1/logo', {
      headers: { 'sec-fetch-site': site },
    }),
    { params: Promise.resolve({ company }) },
  );

beforeEach(() => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('API_BASE_URL', 'https://api.example.org');
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  send.mockReset();
});

it('serves only the logo through the same picture handler as the signed-in pages', async () => {
  send.mockResolvedValue(
    Response.json({
      version: '6f10d36a-beda-42c2-918a-bfb72e460104',
      data: Buffer.from('picture').toString('base64'),
      contentType: 'image/png',
    }),
  );
  const result = await logo('north-1');
  expect(result.status).toBe(200);
  expect(await result.text()).toBe('picture');
  expect(result.headers.get('content-type')).toBe('image/png');
  // Long enough for the next step of a sign-in to have it at once.
  expect(result.headers.get('cache-control')).toBe('private, max-age=60');
  expect(result.headers.get('x-content-type-options')).toBe('nosniff');
  const [url, options] = send.mock.calls[0]!;
  expect(url).toBe('https://api.example.org/companies/north-1/logo');
  expect(new Headers(options?.headers).has('authorization')).toBe(false);
});

it('answers no longer after closure while the other company still has its logo', async () => {
  let closed = false;
  send.mockImplementation(async (url) => {
    if (closed && String(url).endsWith('/acme/logo')) {
      return Response.json({ error: { code: 'not_found' } }, { status: 404 });
    }
    return Response.json({
      version: '6f10d36a-beda-42c2-918a-bfb72e460104',
      data: Buffer.from('picture').toString('base64'),
      contentType: 'image/png',
    });
  });
  const before = await logo('acme');
  expect(before.status).toBe(200);
  closed = true;
  const after = await logo('acme');
  expect([after.status, after.headers.get('cache-control')]).toEqual([404, 'no-store']);
  expect((await logo('birch')).status).toBe(200);
});

it('shows the logo on the sign-in pages of Keycloak, which are at another address', async () => {
  send.mockImplementation(async () =>
    Response.json({
      version: '6f10d36a-beda-42c2-918a-bfb72e460104',
      data: Buffer.from('picture').toString('base64'),
      contentType: 'image/png',
    }),
  );
  for (const site of ['same-site', 'cross-site']) {
    const result = await logo('north-1', site);
    expect([result.status, await result.text()]).toEqual([200, 'picture']);
    expect(result.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
  }
});

it('does not look up a logo for a reserved name, a bad name or a disabled install', async () => {
  expect((await logo('admin')).status).toBe(404);
  expect((await logo('../me/brand')).status).toBe(404);
  vi.stubEnv('COMPANY_ADDRESSES', undefined);
  expect((await logo('north-1')).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});

it('does not serve a script as a logo', async () => {
  send.mockResolvedValue(
    Response.json({
      version: '6f10d36a-beda-42c2-918a-bfb72e460104',
      data: 'YQ==',
      contentType: 'image/svg+xml',
    }),
  );
  expect((await logo('north-1')).status).toBe(500);
});
