import { expect, type APIRequestContext } from '@playwright/test';
import type { CourseModules, SavedItem, SavedModule } from '@open-lms/contracts';
import { MOCK_API_PORT } from '../mock-api/personas';
import { toolCourses } from './tool-course-api';

const COURSES_URL = `http://localhost:${MOCK_API_PORT}/courses`;

/**
 * Takes a lesson out of a course that is then published, and the outside tool of the lesson with
 * it: learners could not open this one any more.
 */
export async function removeLessonAndItsTool(
  request: APIRequestContext,
  token: string,
  { courseId, title }: { courseId: string; title: string },
): Promise<void> {
  const headers = { authorization: `Bearer ${token}` };
  const modulesUrl = `${COURSES_URL}/${courseId}/modules`;
  const { addTool, removeTool } = toolCourses(request, token);
  const tool = await addTool('Quiz');
  /** Saves the course as it was, with these lessons added to its first module. */
  const save = async (was: CourseModules, revision: number, added: SavedItem[]) => {
    const modules = was.modules.map((module, at): SavedModule => {
      const items = module.items.map(({ id, title, description }) => ({ id, title, description }));
      return { id: module.id, title: module.title ?? '', items: at ? items : [...items, ...added] };
    });
    const saved = await request.put(modulesUrl, { headers, data: { revision, modules } });
    expect(saved.ok(), 'mock API saved the modules').toBe(true);
  };
  const before = (await (await request.get(modulesUrl, { headers })).json()) as CourseModules;
  await save(before, before.revision, [{ title, content: { kind: 'lti', toolId: tool.id } }]);
  await save(before, before.revision + 1, []);
  const published = await request.post(`${COURSES_URL}/${courseId}/publish`, { headers });
  expect(published.ok(), 'mock API published the course').toBe(true);
  await removeTool(tool.id);
}
