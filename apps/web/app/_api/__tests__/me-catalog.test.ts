// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { fetchMe } from '../me';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

it('keeps the catalog flag alongside the account menu flag', async () => {
  const me = { ...personWith(), manyLms: true, hasCatalog: true };
  const result = await fetchMe({
    baseUrl: 'http://api.test',
    token: 'token',
    fetch: async () => Response.json(me),
  });
  expect(result).toEqual({ kind: 'ok', me });
});
