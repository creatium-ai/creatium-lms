import { expect, type APIRequestContext } from '@playwright/test';
import type { CourseModules, SavedItem, SavedModule } from '@open-lms/contracts';
import { MOCK_API_PORT } from '../mock-api/personas';
import { toolCourses } from './tool-course-api';

const COURSES_URL = `http://localhost:${MOCK_API_PORT}/courses`;
const headersOf = (token: string) => ({ authorization: `Bearer ${token}` });

/** Saves lessons at the end of the first module, and saves again without them. */
async function removeAdded(
  request: APIRequestContext,
  token: string,
  courseId: string,
  added: SavedItem[],
): Promise<void> {
  const headers = headersOf(token);
  const url = `${COURSES_URL}/${courseId}/modules`;
  const was = (await (await request.get(url, { headers })).json()) as CourseModules;
  const save = async (revision: number, more: SavedItem[]) => {
    const modules = was.modules.map((module, at): SavedModule => {
      const items = module.items.map(({ id, title, description }) => ({ id, title, description }));
      return { id: module.id, title: module.title ?? '', items: at ? items : [...items, ...more] };
    });
    const saved = await request.put(url, { headers, data: { revision, modules } });
    expect(saved.ok(), 'mock API saved the modules').toBe(true);
  };
  await save(was.revision, added);
  await save(was.revision + 1, []);
}

/** Takes this many lessons out of a course at once: "Lesson 1" is the first of them in the list. */
export const removeManyLessons = (
  request: APIRequestContext,
  token: string,
  { courseId, count }: { courseId: string; count: number },
): Promise<void> => {
  const url = 'https://example.org/lesson';
  const content = { kind: 'link', url, completionRule: 'on_open' } as const;
  const added = Array.from({ length: count }, (_, i) => ({ title: `Lesson ${i + 1}`, content }));
  return removeAdded(request, token, courseId, added);
};

/**
 * Takes a lesson out of a course that is then published, and the outside tool of the lesson with
 * it: learners could not open this one any more.
 */
export async function removeLessonAndItsTool(
  request: APIRequestContext,
  token: string,
  { courseId, title }: { courseId: string; title: string },
): Promise<void> {
  const { addTool, removeTool } = toolCourses(request, token);
  const tool = await addTool('Quiz');
  const content = { kind: 'lti', toolId: tool.id } as const;
  await removeAdded(request, token, courseId, [{ title, content }]);
  const headers = headersOf(token);
  const published = await request.post(`${COURSES_URL}/${courseId}/publish`, { headers });
  expect(published.ok(), 'mock API published the course').toBe(true);
  await removeTool(tool.id);
}
