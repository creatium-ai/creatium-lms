import { describe, expect, it, vi } from 'vitest';
import type { ApiResult } from '../../_api/call';
import { isSameOrigin, learnerCaptions, learnerRoute, learnerZip } from '../learner-route';

const SITE = 'https://lms.example.org';
const URL_ = `${SITE}/learner-api/me/thing`;
type Headers_ = Record<string, string>;

function request(method: string, headers: Headers_ = {}, body?: string): Request {
  return new Request(URL_, { method, headers: { host: 'lms.example.org', ...headers }, body });
}
const sameOrigin = (method = 'POST', headers: Headers_ = {}, body?: string): Request =>
  request(method, { 'sec-fetch-site': 'same-origin', ...headers }, body);
const params = <P>(value: P) => ({ params: Promise.resolve(value) });
const ok = async (): Promise<ApiResult<{ n: number }>> => ({ ok: true, data: { n: 1 } });

describe('which requests a learner route accepts', () => {
  it.each<[string, string, Headers_, boolean]>([
    ['a same-origin fetch', 'POST', { 'sec-fetch-site': 'same-origin' }, true],
    ['another site', 'POST', { 'sec-fetch-site': 'cross-site' }, false],
    ['a sister subdomain', 'POST', { 'sec-fetch-site': 'same-site' }, false],
    ['a typed address or bookmark', 'POST', { 'sec-fetch-site': 'none' }, false],
    [
      'another site that also claims our origin',
      'POST',
      { 'sec-fetch-site': 'cross-site', origin: SITE },
      false,
    ],
    ['an older browser posting from our origin', 'POST', { origin: SITE }, true],
    [
      'an older browser posting from another origin',
      'POST',
      { origin: 'https://evil.example' },
      false,
    ],
    ['a post that says nothing about where it is from', 'POST', {}, false],
    ['an origin that is not an address', 'POST', { origin: 'null' }, false],
    [
      'our origin behind a proxy that forwards the host',
      'POST',
      { host: 'web:3000', 'x-forwarded-host': 'lms.example.org', origin: SITE },
      true,
    ],
    ['an older browser reading a list', 'GET', {}, true],
    ['another site reading a list', 'GET', { 'sec-fetch-site': 'cross-site' }, false],
  ])('%s: %s %j is accepted: %s', (_name, method, headers, accepted) => {
    expect(isSameOrigin(request(method, headers))).toBe(accepted);
  });
});

describe('a learner route', () => {
  it('answers with the data and is never stored', async () => {
    const response = await learnerRoute(ok)(sameOrigin(), params({}));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ n: 1 });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('may not be read by another site or guessed to be a script', async () => {
    const response = await learnerRoute(ok)(sameOrigin(), params({}));
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('refuses a request from elsewhere without running anything', async () => {
    const run = vi.fn(ok);
    const response = await learnerRoute(run)(
      request('POST', { 'sec-fetch-site': 'cross-site' }),
      params({}),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: { code: 'forbidden', requestId: null } });
    expect(run).not.toHaveBeenCalled();
  });

  it('hands the address parts and the JSON body to the call', async () => {
    const run = vi.fn((_input: unknown) => ok());
    const sent = sameOrigin('POST', { 'content-type': 'application/json' }, '{"a":1}');
    await learnerRoute(run, { body: true })(sent, params({ id: 'x' }));
    expect(run.mock.calls[0]?.[0]).toEqual({ params: { id: 'x' }, body: { a: 1 } });
  });

  it.each([
    ['is not JSON', { 'content-type': 'application/json' }, '{nope'],
    ['is not sent as JSON', { 'content-type': 'text/plain' }, '{"a":1}'],
  ])('refuses a body that %s', async (_name, headers, body) => {
    const run = vi.fn(ok);
    const response = await learnerRoute(run, { body: true })(
      sameOrigin('POST', headers, body),
      params({}),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: 'validation_failed', requestId: null },
    });
    expect(run).not.toHaveBeenCalled();
  });

  it.each<[string, number, number]>([
    ['not_enrolled', 403, 403],
    ['course_not_published', 409, 409],
    ['unauthenticated', 401, 401],
    ['internal', 500, 500],
    // A host may answer a 502, 503 or 504 with a page of its own, and lose the code.
    ['content_unavailable', 503, 500],
    ['auth_unavailable', 503, 500],
    ['provider_unavailable', 502, 500],
    ['unreachable', 0, 500],
    ['unexpected', 200, 500],
    ['unexpected', 0, 500],
  ])(
    'passes on the code %s (API status %i) as HTTP %i with the reference',
    async (code, status, http) => {
      const failing = async (): Promise<ApiResult<never>> => ({
        ok: false,
        failure: { code: code as 'internal', status, requestId: 'req-3' },
      });
      const response = await learnerRoute(failing)(sameOrigin(), params({}));
      expect(response.status).toBe(http);
      expect(await response.json()).toEqual({ error: { code, requestId: 'req-3' } });
      expect(response.headers.get('cache-control')).toBe('no-store');
    },
  );

  it('passes on what the API named only on a route that asks for it', async () => {
    const failing = async (): Promise<ApiResult<never>> => ({
      ok: false,
      failure: {
        ...{ code: 'package_refused', status: 422, requestId: null },
        ...{ paths: ['no_manifest'], line: 12, column: 3 },
      },
    });
    const error = { code: 'package_refused', requestId: null };
    const silent = await learnerRoute(failing)(sameOrigin(), params({}));
    expect(await silent.json()).toEqual({ error });
    const telling = await learnerRoute(failing, { paths: true })(sameOrigin(), params({}));
    expect(telling.status).toBe(422);
    expect(await telling.json()).toEqual({
      error: { ...error, paths: ['no_manifest'], line: 12, column: 3 },
    });
  });

  it('answers 500 with no detail when the call throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const throwing = async (): Promise<ApiResult<never>> => {
      throw new Error('token abc leaked?');
    };
    const response = await learnerRoute(throwing)(sameOrigin(), params({}));
    expect(response.status).toBe(500);
    expect(await response.text()).toBe('{"error":{"code":"unexpected","requestId":null}}');
  });
});

describe('a route that answers captions', () => {
  const read = async () =>
    ({ ok: true, data: { language: 'de', vtt: 'WEBVTT\n' } }) as const satisfies ApiResult<unknown>;

  it('sends the file as a player reads it, never stored and never taken for anything else', async () => {
    const response = await learnerCaptions(read)(sameOrigin('GET'), params({}));
    expect(await response.text()).toBe('WEBVTT\n');
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'text/vtt; charset=utf-8',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
  });

  it('is not for another site', async () => {
    const asked = request('GET', { 'sec-fetch-site': 'cross-site' });
    expect((await learnerCaptions(read)(asked, params({}))).status).toBe(403);
  });
});

describe('a learner route for a ZIP', () => {
  const data = new Uint8Array([80, 75]).buffer;
  const read = async (): Promise<ApiResult<ArrayBuffer>> => ({ ok: true, data });

  it('refuses HEAD without asking the API to make a file', async () => {
    const make = vi.fn(read);
    const response = await learnerZip(make)(sameOrigin('HEAD'), params({}));
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
    expect(make).not.toHaveBeenCalled();
  });

  it('answers its bytes, kept nowhere', async () => {
    const response = await learnerZip(read)(sameOrigin('GET'), params({}));
    expect(await response.text()).toBe('PK');
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'application/zip',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
  });

  it('is not for another site, nor for an address that was typed', async () => {
    for (const site of ['cross-site', 'none']) {
      const asked = request('GET', { 'sec-fetch-site': site });
      expect((await learnerZip(read)(asked, params({}))).status).toBe(403);
    }
  });
});
