import { describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../test/learning';
import type { ApiCallContext } from '../call';
import { handInMyWork, readMyHandIns } from '../my-hand-ins';

const PATH = `http://api.test/me/attempts/${ATTEMPT_ID}/hand-ins`;
const BODY = {
  id: '6e6e6e6e-0000-4000-8000-000000000001',
  work: { format: 'text', text: 'I start with a story.' },
};

function api() {
  const send = vi.fn<typeof fetch>(async () => Response.json({ items: [], canHandIn: true }));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}

describe('the hand-ins of a learner', () => {
  it('are read and sent at their own address', async () => {
    const { send, context } = api();
    expect(await readMyHandIns(ATTEMPT_ID, context)).toMatchObject({ ok: true });
    await handInMyWork(ATTEMPT_ID, BODY, context);
    expect(send.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
      ['GET', PATH],
      ['POST', PATH],
    ]);
    expect(send.mock.calls[1]?.[1]?.body).toBe(JSON.stringify(BODY));
  });

  it('are never sent with what is no id, or no work', async () => {
    const { send, context } = api();
    const missing = { ok: false, failure: { code: 'not_found' } };
    expect(await readMyHandIns('../me', context)).toMatchObject(missing);
    expect(await handInMyWork('nope', BODY, context)).toMatchObject(missing);
    const script = { ...BODY, work: { format: 'link', url: 'javascript:alert(1)' } };
    expect(await handInMyWork(ATTEMPT_ID, script, context)).toMatchObject({
      failure: { code: 'validation_failed' },
    });
    expect(send).not.toHaveBeenCalled();
  });
});
