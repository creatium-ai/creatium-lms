import { expect, it, vi } from 'vitest';
import type { ApiCallContext } from '../call';
import { answerTeamRequest, readTeamRequests } from '../team-requests';

const ID = '11111111-1111-4111-8111-111111111111';

function api(answer: unknown) {
  const send = vi.fn<typeof fetch>(async () => Response.json(answer));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

it('reads what waits for the caller, and answers one of them', async () => {
  const empty = { total: 0, requests: [] };
  const read = api(empty);
  expect(await readTeamRequests(read.context)).toEqual({ ok: true, data: empty });
  const done = { status: 'enrolled' };
  const { send, context } = api(done);
  expect(await answerTeamRequest(ID, { approve: true }, context)).toEqual({ ok: true, data: done });
  const [url, init] = send.mock.calls[0] ?? [];
  expect([url, init?.method, init?.body]).toEqual([
    `http://api.test/me/team-requests/${ID}/answer`,
    'POST',
    '{"approve":true}',
  ]);
});

it.each([
  ['../people', { approve: true }],
  [ID, null],
  [ID, { approve: 'yes' }],
  [ID, { approve: true, reason: 'Yes' }],
  [ID, { approve: false, reason: 'x'.repeat(161) }],
])('does not send on what is not an answer: %s %j', async (id, input) => {
  const { send, context } = api({});
  expect(await answerTeamRequest(id, input, context)).toMatchObject({
    ok: false,
    failure: { code: 'validation_failed' },
  });
  expect(send).not.toHaveBeenCalled();
});
