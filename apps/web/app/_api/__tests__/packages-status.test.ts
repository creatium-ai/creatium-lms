// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { fetchPackagesStatus } from '../packages-status';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

describe('the packages status API', () => {
  it('asks whether this install takes packages', async () => {
    const send = vi.fn(async (..._sent: Parameters<typeof fetch>) =>
      Response.json({ configured: false }),
    );
    const session = { token: 'token-abc', baseUrl: 'http://api.test', fetch: send };
    expect(await fetchPackagesStatus(session)).toEqual({ ok: true, data: { configured: false } });
    expect(send.mock.calls[0]?.[0]).toBe('http://api.test/packages/status');
  });
});
