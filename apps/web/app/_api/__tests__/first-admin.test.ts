// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFirstAdmin,
  fetchFirstAdminState,
  firstAdminState,
  forgetFirstAdmin,
} from '../first-admin';

const API = 'http://api.test';
const TYPED = ['harbour', 'Quay', '2026'].join('-');
const ADA = { firstName: 'Ada', lastName: 'Alder', email: 'ada@example.test', password: TYPED };

const answering = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));
const refusing = (status: number, code: string, details?: unknown) =>
  answering(status, { error: { code, message: 'not for the page', details } });
const through = (send: unknown) => ({ baseUrl: API, fetch: send as typeof fetch });
const logs = (['error', 'warn', 'info', 'log'] as const).map((level) =>
  vi.spyOn(console, level).mockImplementation(() => undefined),
);

beforeEach(() => {
  forgetFirstAdmin();
  vi.stubEnv('API_BASE_URL', API);
});
afterEach(() => {
  logs.forEach((log) => log.mockClear());
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('reading whether the first admin can be created', () => {
  it.each(['open', 'closed', 'done'] as const)('passes on %s', async (state) => {
    expect(await fetchFirstAdminState(through(answering(200, { state })))).toBe(state);
  });

  it.each([
    ['an install without the page', refusing(404, 'not_found')],
    ['a page of a proxy', answering(200, '<html>')],
    ['no answer', vi.fn(() => Promise.reject(new Error('down')))],
  ])('knows nothing after %s', async (_what, send) => {
    expect(await fetchFirstAdminState(through(send))).toBeNull();
  });

  it('asks on every visit while it is open, and never again once it is done', async () => {
    const send = answering(200, { state: 'open' });
    vi.stubGlobal('fetch', send);
    expect([await firstAdminState(), await firstAdminState()]).toEqual(['open', 'open']);
    expect(send).toHaveBeenCalledTimes(2);

    const done = answering(200, { state: 'done' });
    vi.stubGlobal('fetch', done);
    await firstAdminState();
    vi.useFakeTimers({ now: Date.now() + 1e10 });
    expect(await firstAdminState()).toBe('done');
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('shows sign-in when it knows nothing, and asks again after a minute', async () => {
    const send = refusing(404, 'not_found');
    vi.stubGlobal('fetch', send);
    expect([await firstAdminState(), await firstAdminState()]).toEqual(['done', 'done']);
    expect(send).toHaveBeenCalledTimes(1);
    vi.useFakeTimers({ now: Date.now() + 61_000 });
    await firstAdminState();
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('creating the first admin', () => {
  it('posts what was typed in the body', async () => {
    const send = answering(200, { state: 'done' });
    expect(await createFirstAdmin(ADA, through(send))).toEqual({ kind: 'created' });
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API}/first-admin`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual(ADA);
  });

  it('names the fields that were refused', async () => {
    const details = [
      { path: 'body.password', message: 'At least 12 characters.' },
      { path: 'body.other', message: 'not a field here' },
    ];
    expect(
      await createFirstAdmin(ADA, through(refusing(400, 'validation_failed', details))),
    ).toEqual({ kind: 'refused', fields: { password: 'At least 12 characters.' } });
  });

  it.each([
    [409, 'conflict', 'too_late'],
    [403, 'forbidden', 'no_code'],
    [429, 'too_many_requests', 'wait'],
    [503, 'auth_unavailable', 'unavailable'],
    [500, 'internal', 'unavailable'],
  ])('reads %i %s as %s', async (status, code, kind) => {
    expect(await createFirstAdmin(ADA, through(refusing(status, code)))).toEqual({ kind });
  });

  it('logs neither the password nor the address', async () => {
    await createFirstAdmin(ADA, through(refusing(500, 'internal')));
    await createFirstAdmin(
      ADA,
      through(() => Promise.reject(new Error(`${TYPED} ada@example.test`))),
    );
    expect(JSON.stringify(logs.flatMap((log) => log.mock.calls))).not.toMatch(/Quay|ada@/);
  });
});
