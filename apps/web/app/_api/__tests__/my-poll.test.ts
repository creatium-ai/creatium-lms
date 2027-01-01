import { expect, it, vi } from 'vitest';
import { attemptProgress } from '../../../test/learning';
import { CALLS } from '../../../test/poll';
import { answerPoll } from '../my-poll';

const ATTEMPT = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const SENT = { optionIds: [CALLS.id], withNames: false };

function api() {
  const answer = { attempt: attemptProgress(), poll: { optionIds: [CALLS.id], results: null } };
  const send = vi.fn<typeof fetch>(async () => Response.json(answer));
  return { send, context: { token: 'abc', baseUrl: 'http://api.test', fetch: send } };
}

it('sends the answer to the attempt', async () => {
  const { send, context } = api();
  expect(await answerPoll(ATTEMPT, SENT, context)).toMatchObject({ ok: true });
  const [url, init] = send.mock.calls[0] ?? [];
  expect([init?.method, url]).toEqual(['POST', `http://api.test/me/attempts/${ATTEMPT}/poll`]);
  expect(JSON.parse(String(init?.body))).toEqual(SENT);
});

it('never sends what is no id, or no answer', async () => {
  const { send, context } = api();
  expect(await answerPoll('../me', SENT, context)).toMatchObject({
    failure: { code: 'not_found' },
  });
  for (const wrong of [{ ...SENT, optionIds: [] }, { ...SENT, who: 'me' }, null]) {
    expect(await answerPoll(ATTEMPT, wrong, context)).toMatchObject({
      failure: { code: 'validation_failed' },
    });
  }
  expect(send).not.toHaveBeenCalled();
});
