import {
  MAX_SURVEY_QUESTIONS,
  MAX_SURVEY_TEXT_LENGTH,
  type AnswerSurveyBody,
} from '@open-lms/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../test/learning';
import { sendSurvey } from '../survey';

// Browsers refuse a longer body for a request that outlives its page.
const MOST_BYTES = 64 * 1024;

afterEach(() => vi.unstubAllGlobals());

it('lets the answers to a survey outlive the page, however long they are', async () => {
  const send = vi.fn<typeof fetch>(async () => Response.json({}, { status: 500 }));
  vi.stubGlobal('fetch', send);
  const body: AnswerSurveyBody = {
    withNames: true,
    answers: Array.from({ length: MAX_SURVEY_QUESTIONS }, () => ({
      questionId: crypto.randomUUID(),
      text: '\u4e00'.repeat(MAX_SURVEY_TEXT_LENGTH),
    })),
  };
  await sendSurvey(COURSE_ID, body);
  const [url, init] = send.mock.calls[0] ?? [];
  expect(url).toBe(`/learner-api/me/courses/${COURSE_ID}/survey`);
  expect([init?.body, init?.keepalive]).toEqual([JSON.stringify(body), true]);
  expect(new Blob([String(init?.body)]).size).toBeLessThan(MOST_BYTES);
});
