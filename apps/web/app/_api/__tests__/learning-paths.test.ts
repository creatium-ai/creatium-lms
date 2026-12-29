// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { deleteAssignment } from '../learning-paths';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

it('sends the displayed path assignment due date in the DELETE query', async () => {
  const due = { kind: 'fixed', at: '2099-06-10T14:30:00+05:30' } as const;
  const send = vi.fn(
    async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }),
  );
  const session = { token: 't', baseUrl: 'http://api.test', fetch: send as typeof fetch };

  expect(await deleteAssignment('path', 'assignment', due, session)).toEqual({
    ok: true,
    data: null,
  });
  const sent = send.mock.calls[0];
  if (!sent) {
    throw new Error('Expected a request to remove the assignment');
  }
  const [url, options] = sent;
  const request = new URL(url);
  expect(request.pathname).toBe('/learning-paths/path/assignments/assignment');
  expect(request.search).toContain('%2B05%3A30');
  expect(request.searchParams.get('dueWas')).toBe(JSON.stringify(due));
  expect(options.method).toBe('DELETE');
  expect(options.body).toBeUndefined();
});
