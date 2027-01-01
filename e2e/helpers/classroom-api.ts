import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

/**
 * Gives a course a classroom session with one past date and two people, for who has this token.
 * `inRoom`: the date is in the meeting room and goes on now.
 */
export async function classroomFor(
  request: APIRequestContext,
  token: string,
  courseId: string,
  inRoom = false,
): Promise<void> {
  const response = await request.post(`http://localhost:${MOCK_API_PORT}/__classroom/control`, {
    params: { token },
    data: { courseId, inRoom },
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
