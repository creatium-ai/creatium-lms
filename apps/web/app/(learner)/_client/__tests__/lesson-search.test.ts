import { afterEach, expect, it, vi } from 'vitest';
import { findLessons } from '../lesson-search';

afterEach(() => vi.unstubAllGlobals());

it.each([
  [null, '/learner-api/me/lesson-search?q=a%26b+c'],
  ['next page', '/learner-api/me/lesson-search?q=a%26b+c&cursor=next+page'],
])('asks this site for lessons, with cursor %s', async (cursor, address) => {
  const send = vi.fn<typeof fetch>(async () => Response.json({ items: [], nextCursor: null }));
  vi.stubGlobal('fetch', send);
  expect(await findLessons('a&b c', cursor)).toMatchObject({ ok: true });
  expect(send.mock.calls[0]?.[0]).toBe(address);
});
