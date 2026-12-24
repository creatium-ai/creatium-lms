import { afterEach, expect, it, vi } from 'vitest';
import { catalogProvider } from '../catalog.js';
import { readJson } from '../read-json.js';

afterEach(() => vi.unstubAllGlobals());

it('checks each provider page, including a second page requested before yielding any records', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ access_token: 'sample' }));
  const pages: number[] = [];
  const provider = catalogProvider({
    id: 'library',
    name: 'Library',
    package: {
      oauthConfig: {
        authUrl: 'https://provider.example.test/auth',
        tokenUrl: 'https://provider.example.test/token',
      },
      endpoints: { list: async (_context: object, { page }: { page: number }) => pages.push(page) },
      endpointMeta: { list: { riskLevel: 'read' } },
    },
    oauth: { scopes: [] },
    records: async function* (read) {
      await read('list', { page: 1 });
      await read('list', { page: 2 });
      yield* [];
    },
  });
  const connector = provider.open({ clientId: 'sample', clientSecret: 'sample' }, 'sample');
  const guard = async () => {
    if (pages.length) {
      throw new Error('closed');
    }
  };
  const records = connector.records(new AbortController().signal, guard);
  await expect(Array.fromAsync(records)).rejects.toThrow('closed');
  expect(pages).toEqual([1]);
});

it('checks again before retrying a busy provider', async () => {
  const request = vi.fn(
    async () => new Response(null, { status: 503, headers: { 'retry-after': '0' } }),
  );
  vi.stubGlobal('fetch', request);
  const beforeRequest = async () => {
    if (request.mock.calls.length) {
      throw new Error('closed');
    }
  };
  await expect(
    readJson(new URL('https://provider.example.test/files'), {
      key: 'sample',
      signal: new AbortController().signal,
      beforeRequest,
    }),
  ).rejects.toThrow('closed');
  expect(request).toHaveBeenCalledTimes(1);
});
