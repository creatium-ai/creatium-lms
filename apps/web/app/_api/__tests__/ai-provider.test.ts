// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { checkAiProvider } from '../ai-provider';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const body = { model: 'm1' };
const answering = (status: number, answer: unknown) => ({
  token: 'token-abc',
  baseUrl: 'http://api.test',
  fetch: vi.fn<typeof fetch>(async () => new Response(JSON.stringify(answer), { status })),
});

describe('having a key checked', () => {
  it('gives what the provider said', async () => {
    const session = answering(200, { result: 'ok' });
    const checked = await checkAiProvider('openai', body, session);
    expect(checked).toEqual({ ok: true, data: { result: 'ok' } });
    expect(session.fetch).toHaveBeenCalledExactlyOnceWith(
      'http://api.test/admin/ai-provider/openai/check',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
  });

  it('says when that was asked too often, and keeps every other reason', async () => {
    const no = (status: number, code: string) =>
      checkAiProvider('openai', body, answering(status, { error: { code } }));
    expect(await no(429, 'too_many_requests')).toEqual({ ok: false, kind: 'too_many' });
    expect(await no(403, 'forbidden')).toEqual({ ok: false, kind: 'forbidden' });
  });
});
