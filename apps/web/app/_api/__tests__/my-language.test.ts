import { expect, it, vi } from 'vitest';
import type { ApiCallContext } from '../call';
import { changeMyLanguage, readMyLanguage } from '../my-language';

function api(body: unknown) {
  const send = vi.fn<typeof fetch>(async () => Response.json(body));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

it('is read, and one that only a newer version knows counts as not chosen', async () => {
  const { send, context } = api({ own: 'xx', company: 'es' });
  expect(await readMyLanguage(context)).toEqual({ ok: true, data: { own: null, company: 'es' } });
  expect(send.mock.calls[0]?.[0]).toBe('http://api.test/me/language');
});

it.each(['es', null])('is changed to %s', async (language) => {
  const { send, context } = api({ own: language, company: null });
  expect(await changeMyLanguage({ language }, context)).toMatchObject({ ok: true });
  const [url, init] = send.mock.calls[0] ?? [];
  expect([url, init?.method, init?.body]).toEqual([
    'http://api.test/me/language',
    'PUT',
    JSON.stringify({ language }),
  ]);
});

it.each([{ language: 'xx' }, {}, { language: 'es', userId: 'x' }, null])(
  'never sends %j',
  async (input) => {
    const { send, context } = api({ own: null, company: null });
    expect(await changeMyLanguage(input, context)).toMatchObject({
      ok: false,
      failure: { code: 'validation_failed', status: 400 },
    });
    expect(send).not.toHaveBeenCalled();
  },
);
