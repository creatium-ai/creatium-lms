import { MAX_POLL_OPTIONS, type AnswerPollBody } from '@open-lms/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../../test/learning';
import { sendPoll } from '../poll';

// Browsers refuse a longer body for a request that outlives its page.
const MOST_BYTES = 64 * 1024;

afterEach(() => vi.unstubAllGlobals());

it('lets an answer to a poll outlive the page, however many are chosen', async () => {
  const send = vi.fn<typeof fetch>(async () => Response.json({}, { status: 500 }));
  vi.stubGlobal('fetch', send);
  const body: AnswerPollBody = {
    optionIds: Array.from({ length: MAX_POLL_OPTIONS }, () => crypto.randomUUID()),
    withNames: true,
  };
  await sendPoll(ATTEMPT_ID, body);
  const [url, init] = send.mock.calls[0] ?? [];
  expect(url).toBe(`/learner-api/me/attempts/${ATTEMPT_ID}/poll`);
  expect([init?.body, init?.keepalive]).toEqual([JSON.stringify(body), true]);
  expect(new Blob([String(init?.body)]).size).toBeLessThan(MOST_BYTES);
});
