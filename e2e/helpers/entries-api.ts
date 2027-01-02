import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Makes an entry wait for approval in a course, for whoever has this token. */
export async function entryWaitsIn(
  request: APIRequestContext,
  token: string,
  courseId: string,
): Promise<void> {
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/__entries/control`, {
    params: { token },
    data: { courseId },
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
