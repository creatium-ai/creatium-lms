import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getAccessToken } from '../../../../_auth/session';
import { DELETE, GET, PUT } from '../route';

vi.mock('../../../../_auth/session', () => ({
  getAccessToken: vi.fn(),
  isRenewalPending: async () => false,
  apiBaseUrl: () => 'https://api.test',
}));
vi.mock('../../../../_lms/open-lms', () => ({ companyHeaders: async () => ({}) }));

const token = 'test-phone';
const key = 'A'.repeat(43);
const phone = { token, key, platform: 'ios', timeZone: 'Europe/Berlin' };
const routes = { GET, PUT, DELETE };
const bodies = { GET: undefined, PUT: phone, DELETE: { token } };
type Method = keyof typeof routes;
const methods = Object.keys(routes) as Method[];
const send = vi.fn<typeof fetch>();
const log = vi.fn();
const put = 'PUT';

beforeEach(() => {
  log.mockClear();
  vi.mocked(getAccessToken).mockResolvedValue('session');
  vi.stubGlobal('fetch', send);
  for (const name of ['debug', 'log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, name).mockImplementation(log);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  send.mockReset();
  expect(log).not.toHaveBeenCalled();
});

async function ask(method: Method, body: unknown = bodies[method], site = 'same-origin') {
  const request = new Request('https://learn.test/learner-api/me/devices', {
    method,
    headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const answer = await routes[method](request, { params: Promise.resolve({}) });
  const text = await answer.text();
  for (const secret of [token, key]) {
    expect(text).not.toContain(secret);
    expect(JSON.stringify([...answer.headers])).not.toContain(secret);
  }
  return { status: answer.status, text };
}

it.each(methods)('refuses %s from another site', async (method) => {
  expect((await ask(method, bodies[method], 'cross-site')).status).toBe(403);
  expect(send).not.toHaveBeenCalled();
});

it.each(methods)('requires a session for %s', async (method) => {
  vi.mocked(getAccessToken).mockResolvedValue(null);
  expect((await ask(method)).status).toBe(401);
  expect(send).not.toHaveBeenCalled();
});

it.each(methods)('keeps the 404 for %s when alerts are off', async (method) => {
  send.mockResolvedValue(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
  expect((await ask(method)).status).toBe(404);
});

it.each<[Method, number]>([
  ['GET', 404],
  [put, 409],
])('keeps the status when %s gets a refusal with no body', async (method, status) => {
  send.mockResolvedValue(new Response(null, { status }));
  expect((await ask(method)).status).toBe(status);
});

it.each<[Method, object]>([
  [put, { token }],
  [put, { ...phone, company: 'Harbor Learning' }],
  ['DELETE', phone],
  ['DELETE', {}],
])('rejects an invalid %s body before calling the API', async (method, body) => {
  expect((await ask(method, body)).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});

it('keeps the 409 but drops the API message when a phone needs a new token', async () => {
  const error = { code: 'conflict', message: JSON.stringify(phone) };
  send.mockResolvedValue(Response.json({ error }, { status: 409 }));
  const answer = await ask(put);
  expect(answer.status).toBe(409);
  expect(JSON.parse(answer.text).error.code).toBe(error.code);
});

it.each(methods)('sends %s as the signed-in person and returns no device data', async (method) => {
  send.mockResolvedValue(new Response(null, { status: 204 }));
  expect(await ask(method)).toEqual({ status: 200, text: 'null' });
  expect(send).toHaveBeenCalledExactlyOnceWith(
    'https://api.test/me/devices',
    expect.objectContaining({
      method,
      headers: expect.objectContaining({ authorization: 'Bearer session' }),
      body: JSON.stringify(bodies[method]),
    }),
  );
});

it('keeps a failed request out of the answer and logs', async () => {
  send.mockRejectedValue(new Error(JSON.stringify(phone)));
  expect((await ask(put)).status).toBe(500);
});
