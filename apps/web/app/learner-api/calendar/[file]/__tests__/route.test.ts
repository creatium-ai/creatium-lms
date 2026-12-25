// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as route from '../route';

const API = 'https://api.example.org';
const KEY = 'Ab-_'.repeat(10) + 'xyz';
const FILE = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n';
const NO_KEPT_COPY = {
  'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};

const send = vi.fn<typeof fetch>();
const written = vi.fn<(...said: unknown[]) => void>();

beforeEach(() => {
  vi.stubEnv('API_BASE_URL', API);
  vi.stubGlobal('fetch', send);
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(written);
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  send.mockReset();
  written.mockReset();
});

const calendar = (status = 200, headers = {}) =>
  new Response(FILE, {
    status,
    headers: { 'content-type': 'text/calendar; charset=utf-8', ...headers },
  });
const refusal = (status: number, headers = {}) =>
  Response.json({ error: { code: 'x', message: KEY, requestId: 'r' } }, { status, headers });
const get = (file = `${KEY}.ics`, headers = {}) =>
  route.GET(new Request(`https://lms.example.org/learner-api/calendar/${file}`, { headers }), {
    params: Promise.resolve({ file }),
  });
const headersOf = (response: Response) => Object.fromEntries(response.headers);

describe('the address a calendar app reads', () => {
  it('answers the file as it came, for nobody else to keep', async () => {
    send.mockResolvedValue(calendar());
    const response = await get();
    expect([response.status, await response.text()]).toEqual([200, FILE]);
    expect(headersOf(response)).toEqual({
      ...NO_KEPT_COPY,
      'content-disposition': 'attachment; filename="due-dates.ics"',
      'content-type': 'text/calendar; charset=utf-8',
    });
  });

  it('passes on the key and the address it is asked from, and no cookie or sign-in', async () => {
    send.mockResolvedValue(calendar());
    await get(undefined, {
      cookie: 'session=secret',
      authorization: 'Bearer secret',
      'x-forwarded-for': '198.51.100.1, 203.0.113.7',
    });
    const [url, asked] = send.mock.calls[0]!;
    expect(url).toBe(`${API}/calendar/${KEY}`);
    expect(asked).toMatchObject({ cache: 'no-store', redirect: 'error' });
    expect(Object.fromEntries(new Headers(asked?.headers))).toEqual({
      accept: 'text/calendar',
      'x-forwarded-for': '203.0.113.7',
    });
  });

  it('can only be read', () => {
    expect(Object.keys(route)).toEqual(['GET']);
  });
});

describe('an address that opens nothing', () => {
  it.each([`${KEY}.ics`, KEY, 'x.ics', '.ics', '..%2F..%2Fme.ics', 'ab/c?d#e.ics'])(
    'answers %s with the same 404',
    async (file) => {
      send.mockResolvedValue(refusal(404));
      const response = await get(encodeURIComponent(file));
      expect([response.status, await response.text()]).toEqual([404, '']);
      expect(headersOf(response)).toEqual(NO_KEPT_COPY);
      const [url] = send.mock.calls[0]!;
      expect(new URL(String(url)).pathname).toMatch(/^\/calendar\/[^/]*$/);
      expect(new URL(String(url)).search).toBe('');
    },
  );
});

describe('a calendar that cannot be read right now', () => {
  // An app that takes an error for an empty calendar removes what the person had.
  const expectNoCalendar = async (response: Response, status: number, wait: string) => {
    expect([response.status, await response.text()]).toEqual([status, '']);
    expect(headersOf(response)).toEqual({ ...NO_KEPT_COPY, 'retry-after': wait });
  };

  it('says when to come back after too many reads', async () => {
    send.mockResolvedValue(refusal(429, { 'retry-after': '1200' }));
    await expectNoCalendar(await get(), 429, '1200');
  });

  it.each([
    ['fails', () => Promise.resolve(refusal(500))],
    ['is not ready', () => Promise.resolve(refusal(503))],
    ['answers something else', () => Promise.resolve(new Response('<html>', { status: 200 }))],
    ['is down', () => Promise.reject(new TypeError(`fetch failed for ${API}/calendar/${KEY}`))],
    [
      'stops half way',
      () => {
        const body = new ReadableStream({ start: (it) => it.error(new Error(KEY)) });
        return Promise.resolve(
          new Response(body, { headers: { 'content-type': 'text/calendar' } }),
        );
      },
    ],
  ])('asks to be tried again when the API %s, and writes the key nowhere', async (_what, does) => {
    send.mockImplementation(does);
    await expectNoCalendar(await get(), 503, '900');
    expect(JSON.stringify(written.mock.calls)).not.toContain(KEY.slice(0, 20));
  });

  it('says so too when the web app was not told where the API is', async () => {
    vi.stubEnv('API_BASE_URL', '');
    await expectNoCalendar(await get(), 503, '900');
  });
});
