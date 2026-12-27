import { expect, type APIRequestContext } from '@playwright/test';
import type { CourseFileControl } from '../mock-api/course-file';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Holds back or refuses the file of a course for one test, or leaves its tools out. */
export async function controlCourseFile(
  request: APIRequestContext,
  token: string,
  command: CourseFileControl,
): Promise<void> {
  const url = `http://localhost:${MOCK_API_PORT}/__course-file/control`;
  const response = await request.post(url, { params: { token }, data: command });
  expect(response.ok(), 'mock API took the command').toBe(true);
}
