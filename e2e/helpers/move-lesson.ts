import type { CourseModules } from '@open-lms/contracts';
import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

/** Someone else moves a lesson to the end of another module. Both are given by name. */
export async function moveLessonElsewhere(
  request: APIRequestContext,
  token: string,
  { course, lesson, to }: { course: string; lesson: string; to: string },
): Promise<void> {
  const url = `${MOCK_API_URL}/courses/${course}/modules`;
  const headers = { authorization: `Bearer ${token}` };
  const { revision, modules } = (await (
    await request.get(url, { headers })
  ).json()) as CourseModules;
  const isMoved = ({ title }: { title: string }): boolean => title === lesson;
  const moved = modules.flatMap(({ items }) => items.filter(isMoved));
  const next = modules.map(({ id, title, items }) => ({
    id,
    title,
    items: [...items.filter((item) => !isMoved(item)), ...(title === to ? moved : [])].map(
      (item) => ({ id: item.id, title: item.title, description: item.description }),
    ),
  }));
  const response = await request.put(url, { headers, data: { revision, modules: next } });
  expect(response.ok(), 'mock API moved the lesson').toBe(true);
}
