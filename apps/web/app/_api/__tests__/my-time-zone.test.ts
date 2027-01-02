import { expect, it, vi } from 'vitest';
import { keepMyTimeZone } from '../my-time-zone';

const answering = () => {
  const send = vi.fn<typeof fetch>(async () => Response.json({ timeZone: 'Asia/Kolkata' }));
  return { send, context: { token: 'abc', baseUrl: 'http://api.test', fetch: send } };
};

it('sends the zone to the one address that means the caller', async () => {
  const { send, context } = answering();
  const body = { timeZone: 'Asia/Kolkata' };
  expect(await keepMyTimeZone(body, context)).toEqual({ ok: true, data: body });
  const [url, init] = send.mock.calls[0] ?? [];
  expect([url, init?.method, init?.body]).toEqual([
    'http://api.test/me/time-zone',
    'PUT',
    JSON.stringify(body),
  ]);
});

it.each([
  null,
  {},
  { timeZone: '+05:30' },
  { timeZone: 'West/Nowhere' },
  { timeZone: 'UTC', userId: 'x' },
])('never sends %o', async (input) => {
  const { send, context } = answering();
  expect(await keepMyTimeZone(input, context)).toMatchObject({
    ok: false,
    failure: { code: 'validation_failed' },
  });
  expect(send).not.toHaveBeenCalled();
});
