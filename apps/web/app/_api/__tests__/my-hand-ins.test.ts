import { describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../test/learning';
import type { ApiCallContext } from '../call';
import { handInMyWork, readMyHandIns, sendPeerReview, takePeerWork } from '../my-hand-ins';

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

describe('the reviews a learner gives', () => {
  const reviewId = '6e6e6e6e-0000-4000-8000-000000000002';
  const answers = [{ words: 'A clear start.' }, { points: 4 }];
  const PEERS = `http://api.test/me/attempts/${ATTEMPT_ID}/peer-reviews`;

  it('are taken and sent at their own address', async () => {
    const { send, context } = api();
    await takePeerWork(ATTEMPT_ID, context);
    await sendPeerReview({ attemptId: ATTEMPT_ID, reviewId }, { answers }, context);
    expect(send.mock.calls.map(([url]) => url)).toEqual([PEERS, `${PEERS}/${reviewId}`]);
    expect(send.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ answers }));
  });

  it('are never sent with what is no id, or no answer', async () => {
    const { send, context } = api();
    const missing = { failure: { code: 'not_found' } };
    expect(await takePeerWork('../me', context)).toMatchObject(missing);
    const wrong = { attemptId: ATTEMPT_ID, reviewId: '../x' };
    expect(await sendPeerReview(wrong, { answers }, context)).toMatchObject(missing);
    const ids = { attemptId: ATTEMPT_ID, reviewId };
    const empty = { answers: [{ words: ' ' }, { points: 9 }] };
    expect(await sendPeerReview(ids, empty, context)).toMatchObject({
      failure: { code: 'validation_failed' },
    });
    expect(send).not.toHaveBeenCalled();
  });
});
