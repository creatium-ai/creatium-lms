import { afterEach, expect, it, vi } from 'vitest';
import { findElsewhere } from '../found-elsewhere';

afterEach(() => vi.unstubAllGlobals());

it('asks this site, once, for what has the words', async () => {
  const send = vi.fn<typeof fetch>(async () => Response.json({ notifications: [], policies: [] }));
  vi.stubGlobal('fetch', send);
  expect(await findElsewhere('a&b c')).toMatchObject({ ok: true });
  expect(send.mock.calls.map(([address]) => address)).toEqual([
    '/learner-api/me/found-elsewhere?q=a%26b+c',
  ]);
});
