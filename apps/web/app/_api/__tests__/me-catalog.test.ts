// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { personWith } from '../../../test/me';
import { fetchMe } from '../me';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

it.each([{}, { hasCatalog: true }, { catalogCheckFailed: true }, { hasCommunity: true }])(
  'keeps catalog information alongside the account menu flag: %j',
  async (catalog) => {
    const me = { ...personWith(), manyLms: true, ...catalog };
    const result = await fetchMe({
      baseUrl: 'http://api.test',
      token: 'token',
      fetch: async () => Response.json(me),
    });
    expect(result).toEqual({ kind: 'ok', me });
  },
);
