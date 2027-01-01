// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readPublicBadge, readPublicBadgeLogo } from '../public-badge';

vi.mock('../../_auth/session', () => ({ apiBaseUrl: () => 'https://api.example.test' }));
vi.mock('next/headers', () => ({
  headers: async () =>
    new Headers({
      cookie: 'session=synthetic',
      authorization: 'Bearer synthetic',
      'x-forwarded-for': '198.51.100.9, 203.0.113.7',
    }),
}));

const KEY = 'Ab-_'.repeat(10) + 'xyz';
const BADGE = {
  ...{ name: 'First aid', about: 'Finished the training.', shape: 'shield' },
  ...{ person: 'Riya Kept', company: null, look: null, logo: null, givenOn: '2026-12-31' },
};
const send = vi.fn<typeof fetch>();
const asked = () => send.mock.calls.map(([url]) => url);

beforeEach(() => {
  send.mockReset().mockImplementation(async () => Response.json(BADGE));
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('asks without the session of whoever looks, and says only where the visit came from', async () => {
  expect(await readPublicBadge(KEY)).toEqual({ ok: true, data: BADGE });
  expect(asked()).toEqual([`https://api.example.test/public/badges/${KEY}`]);
  expect(send.mock.calls[0]?.[1]).toMatchObject({ cache: 'no-store', redirect: 'error' });
  expect(send.mock.calls[0]?.[1]?.headers).toEqual({
    accept: 'application/json',
    'x-forwarded-for': '203.0.113.7',
  });
});

it('asks for the logo with the same key', async () => {
  await readPublicBadgeLogo(KEY);
  expect(asked()).toEqual([`https://api.example.test/public/badges/${KEY}/logo`]);
});

it.each(['', '../../me', `${KEY}/logo`, `${KEY}x`])(
  'never puts %j, which is no key, into an address',
  async (key) => {
    await readPublicBadge(key);
    expect(asked()).toEqual(['https://api.example.test/public/badges/none']);
  },
);

it('has an answer when none came, and does not log the key', async () => {
  const logged = (['log', 'info', 'warn', 'error'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(() => undefined),
  );
  send.mockRejectedValue(new Error(`no answer from ${KEY}`));
  const failure = { code: 'unreachable', status: 0, requestId: null };
  expect(await readPublicBadge(KEY)).toEqual({ ok: false, failure });
  expect(JSON.stringify(logged.flatMap(({ mock }) => mock.calls))).not.toContain(KEY);
});
