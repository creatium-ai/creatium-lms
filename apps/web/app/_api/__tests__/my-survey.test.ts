import { describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../test/learning';
import { STARS } from '../../../test/survey';
import type { ApiCallContext } from '../call';
import { answerMySurvey, readMySurvey, skipMySurvey } from '../my-survey';

function api() {
  const send = vi.fn<typeof fetch>(async () => Response.json({ survey: null }));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  return { send, context };
}
const PATH = `http://api.test/me/courses/${COURSE_ID}/survey`;
const SENT = { withNames: false, answers: [{ questionId: STARS.id, stars: 4 }] };

describe('the survey of a learner', () => {
  it('is read, answered and skipped at its own addresses', async () => {
    const { send, context } = api();
    await readMySurvey(COURSE_ID, context);
    await answerMySurvey(COURSE_ID, SENT, context);
    await skipMySurvey(COURSE_ID, context);
    expect(send.mock.calls.map(([url, init]) => [init?.method, url])).toEqual([
      ['GET', PATH],
      ['POST', PATH],
      ['POST', `${PATH}/skip`],
    ]);
    expect(send.mock.calls[1]?.[1]?.body).toBe(JSON.stringify(SENT));
  });

  it('keeps the review token when reading and answering a survey', async () => {
    const { send, context } = api();
    const review = 'c'.repeat(64);
    const survey = { withNames: false, questions: [STARS], review };
    send.mockResolvedValueOnce(Response.json({ survey }));
    expect(await readMySurvey(COURSE_ID, context)).toEqual({ ok: true, data: { survey } });
    await answerMySurvey(COURSE_ID, { ...SENT, review }, context);
    expect(JSON.parse(String(send.mock.calls[1]?.[1]?.body))).toEqual({ ...SENT, review });
  });

  it('never sends what is no id, or no answer', async () => {
    const { send, context } = api();
    const missing = { ok: false, failure: { code: 'not_found' } };
    expect(await readMySurvey('../me', context)).toMatchObject(missing);
    expect(await answerMySurvey('nope', SENT, context)).toMatchObject(missing);
    expect(await skipMySurvey('nope', context)).toMatchObject(missing);
    const wrong = { withNames: false, answers: [{ questionId: STARS.id, stars: 9 }] };
    expect(await answerMySurvey(COURSE_ID, wrong, context)).toMatchObject({
      failure: { code: 'validation_failed' },
    });
    expect(send).not.toHaveBeenCalled();
  });
});
