import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

/**
 * Makes one learner's work wait for a review in a course, for whoever has this token. With reviews,
 * the notes of two more people wait, that learners reviewed.
 */
export async function handInFor(
  request: APIRequestContext,
  token: string,
  courseId: string,
  withReviews = false,
): Promise<void> {
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/__hand-ins/control`, {
    params: { token },
    data: { courseId, withReviews },
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
