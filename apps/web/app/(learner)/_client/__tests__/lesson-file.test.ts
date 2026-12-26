import { afterEach, expect, it, vi } from 'vitest';
import { fileAddress, lookAtFile } from '../lesson-file';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['there', async () => new Response(null, { status: 200 })],
  ['replaced', async () => new Response(null, { status: 409 })],
  ['failed', async () => new Response(null, { status: 404 })],
  ['failed', async () => Promise.reject(new TypeError('offline'))],
])('says that a file is %s, without fetching it', async (there, answer) => {
  const fetcher = vi.fn<typeof fetch>(answer);
  vi.stubGlobal('fetch', fetcher);
  expect(await lookAtFile(fileAddress('c1/items/i1', 'f1'))).toBe(there);
  expect(fetcher.mock.calls[0]?.[0]).toBe('/learner-api/me/courses/c1/items/i1/file?fileId=f1');
  expect(fetcher.mock.calls[0]?.[1]?.method).toBe('HEAD');
});
