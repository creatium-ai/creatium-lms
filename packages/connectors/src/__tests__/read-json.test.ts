import { afterEach, describe, expect, it, vi } from 'vitest';
import { readJson } from '../read-json.js';

const read = () =>
  readJson(new URL('https://provider.example.test/files'), {
    key: 'key',
    signal: new AbortController().signal,
    attempts: 1,
  });
const answer = (body: BodyInit) =>
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(body, { status: 403 })));
const googleSays = (reason: string) =>
  answer(JSON.stringify({ error: { code: 403, errors: [{ domain: 'usageLimits', reason }] } }));

afterEach(() => vi.unstubAllGlobals());

describe('a provider that answers 404', () => {
  const url = new URL('https://provider.example.test/files/1');
  const ask = (status: number, mayBeGone?: boolean) => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status })));
    const { signal } = new AbortController();
    return readJson(url, { key: 'key', signal, attempts: 1, mayBeGone });
  };

  it('has nothing for a caller who can go on without it, and fails for any other', async () => {
    expect(await ask(404, true)).toBeUndefined();
    await expect(ask(404)).rejects.toMatchObject({ reason: 'unavailable' });
  });

  it.each([
    [401, 'key_refused'],
    [403, 'missing_access'],
    [503, 'unavailable'],
  ])('is not one that answers %i', async (status, reason) => {
    await expect(ask(status, true)).rejects.toMatchObject({ reason });
  });
});

describe('a provider that answers 403', () => {
  it.each(['userRateLimitExceeded', 'rateLimitExceeded', 'dailyLimitExceeded'])(
    'is only busy when it says %s',
    async (reason) => {
      googleSays(reason);
      await expect(read()).rejects.toMatchObject({ reason: 'unavailable' });
    },
  );

  it('took the access away when it says anything else', async () => {
    googleSays('insufficientFilePermissions');
    await expect(read()).rejects.toMatchObject({ reason: 'missing_access' });
    answer('not json');
    await expect(read()).rejects.toMatchObject({ reason: 'missing_access' });
  });
});
