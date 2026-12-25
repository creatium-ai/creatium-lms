import { expect, it, vi } from 'vitest';
import type { ApiCallContext } from '../call';
import { pickActiveCourse } from '../active-course';

const CHOICE = { courseId: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f' };

function api() {
  const send = vi.fn<typeof fetch>(async () => Response.json(CHOICE));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

it('sends the course that was picked, and nothing about who picked it', async () => {
  const { send, context } = api();
  expect(await pickActiveCourse(CHOICE, context)).toEqual({ ok: true, data: CHOICE });
  const [url, init] = send.mock.calls[0] ?? [];
  expect([url, init?.method, init?.body]).toEqual([
    'http://api.test/me/active-course',
    'PUT',
    JSON.stringify(CHOICE),
  ]);
});

it.each([[{ courseId: 'none' }], [{ ...CHOICE, userId: 'someone' }], [null]])(
  'never sends %j',
  async (input) => {
    const { send, context } = api();
    expect(await pickActiveCourse(input, context)).toMatchObject({
      ok: false,
      failure: { code: 'validation_failed', status: 400 },
    });
    expect(send).not.toHaveBeenCalled();
  },
);
