// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { forwardList } from '../enrolment-list';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const FILE = 'email,course,change\nana@example.com,Fire safety,add\n';
const SEEN = 'a'.repeat(128);
const SAVED = { given: 1, taken: 0, unchanged: 0, stays: 0, leftOut: 0 };
const answering = () => vi.fn(async () => new Response(JSON.stringify(SAVED), { status: 200 }));
const upload = (query: string) =>
  new Request(`http://lms.test/x${query}`, {
    method: 'PUT',
    body: FILE,
    headers: { 'content-length': String(FILE.length) },
  });
const session = (send: typeof fetch) => ({
  ...{ token: 'token-abc', baseUrl: 'http://api.test', fetch: send },
});

describe('passing a list of another system on to the API', () => {
  it('sends it as a file of any kind, with the key of the check', async () => {
    const send = answering();
    expect(await forwardList(upload(`?seen=${SEEN}`), session(send))).toEqual({
      ...{ ok: true, data: SAVED },
    });
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`http://api.test/enrolments/list?seen=${SEEN}`);
    expect(new Headers(init.headers).get('content-type')).toBe('application/octet-stream');
  });

  it('asks nothing of the API without that key', async () => {
    const send = answering();
    expect(await forwardList(upload(''), session(send))).toMatchObject({
      failure: { code: 'validation_failed' },
    });
    expect(send).not.toHaveBeenCalled();
  });
});
