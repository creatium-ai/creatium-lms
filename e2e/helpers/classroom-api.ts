import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Gives a course a classroom session with one past date and two people, for who has this token. */
export async function classroomFor(
  request: APIRequestContext,
  token: string,
  courseId: string,
): Promise<void> {
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/__classroom/control`, {
    params: { token },
    data: { courseId },
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
