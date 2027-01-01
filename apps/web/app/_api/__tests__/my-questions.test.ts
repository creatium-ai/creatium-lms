import { describe, expect, it, vi } from 'vitest';
import { ATTEMPT_ID } from '../../../test/learning';
import type { ApiCallContext } from '../call';
import { answerMyQuestion, beginMyTry, readMyQuestions } from '../my-questions';

const TRY = '7e7e7e7e-0000-4000-8000-000000000001';
const PATH = `http://api.test/me/attempts/${ATTEMPT_ID}/question-tries`;
const MINE = {
  ...{ passPercent: 80, tries: null, count: 2, triesUsed: 0 },
  ...{ running: null, last: null, canBegin: true },
};

function api(body: unknown) {
  const send = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body)));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  const sent = () => send.mock.calls.map(([url, init]) => [init?.method, String(url), init?.body]);
  return { send, context, sent };
}

describe('the questions of a lesson', () => {
  it('are read, and a try begins, at the address of the attempt', async () => {
    const { context, sent } = api(MINE);
    expect(await readMyQuestions(ATTEMPT_ID, context)).toEqual({ ok: true, data: MINE });
    await beginMyTry(ATTEMPT_ID, context);
    expect(sent()).toEqual([
      ['GET', PATH, undefined],
      ['POST', PATH, undefined],
    ]);
  });

  it('take an answer, and nothing else that was sent', async () => {
    const { context, sent } = api({ ...MINE, shown: null });
    const body = { place: 1, answer: { text: ' Cold call ' } };
    const ids = { attemptId: ATTEMPT_ID, tryId: TRY };
    expect((await answerMyQuestion(ids, body, context)).ok).toBe(true);
    const read = JSON.stringify({ place: 1, answer: { text: 'Cold call' } });
    expect(sent()).toEqual([['POST', `${PATH}/${TRY}/answers`, read]]);
  });

  it('call nobody for what is no id, or no answer', async () => {
    const { context, send } = api(MINE);
    const body = { place: 1, answer: { text: 'Yes' } };
    const calls = [
      await readMyQuestions('../people', context),
      await beginMyTry('../people', context),
      await answerMyQuestion({ attemptId: ATTEMPT_ID, tryId: '..' }, body, context),
      await answerMyQuestion(
        { attemptId: ATTEMPT_ID, tryId: TRY },
        { ...body, right: true },
        context,
      ),
    ];
    expect(calls.map((one) => (one.ok ? 200 : one.failure.status))).toEqual([404, 404, 404, 400]);
    expect(send).not.toHaveBeenCalled();
  });
});
