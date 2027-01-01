import { describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../test/learning';
import type { ApiCallContext } from '../call';
import { myAnnouncements } from '../course-announcements';

function api() {
  const send = vi.fn<typeof fetch>(async () => Response.json({ items: [], nextCursor: null }));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

describe('the announcements of a learner', () => {
  it('are read from the course they are in', async () => {
    const { send, context } = api();
    const input = { courseId: COURSE_ID, limit: '1', cursor: 'a b' };
    expect(await myAnnouncements(input, context)).toMatchObject({ ok: true });
    const url = new URL(String(send.mock.calls[0]?.[0]));
    expect(url.pathname).toBe(`/me/courses/${COURSE_ID}/announcements`);
    expect(Object.fromEntries(url.searchParams)).toEqual({ limit: '1', cursor: 'a b' });
  });

  it('are never asked for with what is no id or no cursor', async () => {
    const { send, context } = api();
    const refused = { ok: false, failure: { code: 'validation_failed' } };
    expect(await myAnnouncements({ courseId: '../me' }, context)).toMatchObject(refused);
    const long = { courseId: COURSE_ID, cursor: 'a'.repeat(513) };
    expect(await myAnnouncements(long, context)).toMatchObject(refused);
    expect(send).not.toHaveBeenCalled();
  });
});
