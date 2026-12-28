import { afterEach, expect, it, vi } from 'vitest';
import { connected } from '../../../../test/connections';
import { readConnectors, readMyName } from '../my-settings';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['the accounts', readConnectors, '/learner-api/me/connectors', { items: [connected()] }],
  ['the name', readMyName, '/learner-api/me/name', { displayName: 'Li Wei', canChange: true }],
])(
  'reads %s from our own server, past any copy the browser kept',
  async (_what, read, at, body) => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => Response.json(body));
    vi.stubGlobal('fetch', fetcher);
    expect(await read()).toEqual({ ok: true, data: body });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      at,
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
  },
);
