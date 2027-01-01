import { expect, it, vi } from 'vitest';
import type { ApiCallContext } from '../call';
import { changeNoticeChoice, readNoticeChoices } from '../notice-choices';

const OFF = { notice: 'course_due', channel: 'email', on: false };
const ANSWER = { items: [OFF] };

function api() {
  const send = vi.fn<typeof fetch>(async () => Response.json(ANSWER));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

it('reads and changes them at the one address that means the caller', async () => {
  const { send, context } = api();
  expect(await readNoticeChoices(context)).toEqual({ ok: true, data: ANSWER });
  expect(await changeNoticeChoice(OFF, context)).toEqual({ ok: true, data: ANSWER });
  const calls = send.mock.calls.map(([url, init]) => [url, init?.method, init?.body]);
  expect(calls).toEqual([
    ['http://api.test/me/notice-choices', 'GET', undefined],
    ['http://api.test/me/notice-choices', 'PUT', JSON.stringify(OFF)],
  ]);
});

it.each([null, {}, { ...OFF, on: 'no' }, { ...OFF, notice: 'own_sign_in' }, { ...OFF, more: 1 }])(
  'does not send on what is not a choice: %j',
  async (input) => {
    const { send, context } = api();
    expect(await changeNoticeChoice(input, context)).toMatchObject({
      ok: false,
      failure: { code: 'validation_failed', status: 400 },
    });
    expect(send).not.toHaveBeenCalled();
  },
);
