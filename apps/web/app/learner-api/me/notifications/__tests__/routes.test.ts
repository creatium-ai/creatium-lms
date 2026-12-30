import { afterEach, expect, it, vi } from 'vitest';
import { callApi } from '../../../../_api/call';
import { POST } from '../opened/route';
import { GET } from '../route';
import { GET as count } from '../unopened/route';

vi.mock('../../../../_api/call', () => ({ callApi: vi.fn() }));
const api = vi.mocked(callApi);
const context = { params: Promise.resolve({}) };
const base = 'https://example.org';
const inbox = '/me/notifications';
const id = '22222222-3333-4444-8555-666666666666';
function post(body: unknown, site = 'same-origin') {
  return POST(
    new Request(base, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
    }),
    context,
  );
}
afterEach(() => vi.resetAllMocks());

it('refuses other sites and malformed targets before any write', async () => {
  expect((await post({ all: true }, 'cross-site')).status).toBe(403);
  expect((await post({ id: '../other' })).status).toBe(400);
  expect((await post({ id, all: true })).status).toBe(400);
  expect(api).not.toHaveBeenCalled();
});

it.each([
  [{ id }, '/' + id],
  [{ all: true }, ''],
] as const)('marks only the requested scope %j', async (body, part) => {
  api.mockResolvedValue({ ok: true, data: null });
  const response = await post(body);
  expect(response.status).toBe(200);
  expect(api).toHaveBeenCalledWith(
    expect.objectContaining({ method: 'PUT', path: inbox + part + '/opened' }),
  );
});

it('passes on sign-in failures and keeps the cursor intact', async () => {
  api.mockResolvedValue({
    ok: false,
    failure: { status: 401, code: 'unauthenticated', requestId: null },
  });
  const request = new Request(base + '?cursor=more%2B1');
  expect((await GET(request, context)).status).toBe(401);
  expect(api.mock.calls[0]?.[0].query).toEqual({ cursor: 'more+1' });
  expect((await count(request, context)).status).toBe(401);
  expect(api.mock.calls[1]?.[0].path).toBe(inbox + '/unopened');
});
