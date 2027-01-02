import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';
import type { SurveyControl } from '../mock-api/survey';

/** Makes one course of the mock API ask for feedback, with or without answers so far. */
export async function askFeedback(
  request: APIRequestContext,
  token: string,
  control: SurveyControl,
): Promise<void> {
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/__survey/control`, {
    params: { token },
    data: control,
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
