import { describe, expect, it, vi } from 'vitest';
import type { ApiCallContext } from '../call';
import { searchMyLessons } from '../lesson-search';

function api() {
  const send = vi.fn<typeof fetch>(async () => Response.json({ items: [], nextCursor: null }));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

describe('the search in my lessons', () => {
  it.each([
    ['q=+box+', 'q=box&limit=10'],
    ['q=box%26limit%3D50&cursor=next&limit=50', 'q=box%26limit%3D50&cursor=next&limit=10'],
  ])('passes %s on as %s', async (asked, sent) => {
    const { send, context } = api();
    expect(await searchMyLessons(new URLSearchParams(asked), context)).toMatchObject({ ok: true });
    expect(send.mock.calls[0]?.[0]).toBe(`http://api.test/me/lesson-search?${sent}`);
  });

  it.each(['', 'q=', 'q=b', `q=${'b'.repeat(101)}`, 'q=box&cursor='])(
    'does not ask the API with "%s"',
    async (asked) => {
      const { send, context } = api();
      expect(await searchMyLessons(new URLSearchParams(asked), context)).toMatchObject({
        failure: { code: 'validation_failed' },
      });
      expect(send).not.toHaveBeenCalled();
    },
  );
});
