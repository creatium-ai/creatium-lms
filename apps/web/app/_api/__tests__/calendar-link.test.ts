import { describe, expect, it, vi } from 'vitest';
import type { ApiCallContext } from '../call';
import { endCalendarLink, makeCalendarLink, readCalendarLink } from '../calendar-link';

const SINCE = '2026-12-05T09:00:00.000Z';
const MADE = { since: SINCE, url: 'https://lms.example.org/learner-api/calendar/key.ics' };

function api(body: unknown, status = 200) {
  const send = vi.fn<typeof fetch>(async () => Response.json(body, { status }));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}
const refusal = (code: string) => ({ error: { code, message: 'no', requestId: 'r-1' } });

describe('my calendar link', () => {
  it.each([
    ['read', readCalendarLink, 'GET', { since: SINCE }],
    ['made', makeCalendarLink, 'POST', MADE],
    ['turned off', endCalendarLink, 'DELETE', { since: null }],
  ])('is %s at the one address that means the caller', async (_, run, method, answer) => {
    const { send, context } = api(answer);
    expect(await run(context)).toEqual({ ok: true, data: answer });
    const [url, init] = send.mock.calls[0] ?? [];
    expect([url, init?.method]).toEqual(['http://api.test/me/calendar-link', method]);
  });

  it('is nothing to show with an API from before it', async () => {
    const { context } = api(refusal('not_found'), 404);
    expect(await readCalendarLink(context)).toEqual({ ok: true, data: undefined });
  });

  it('says so when it cannot be read', async () => {
    const { context } = api(refusal('internal'), 500);
    expect(await readCalendarLink(context)).toMatchObject({ ok: false });
  });
});
