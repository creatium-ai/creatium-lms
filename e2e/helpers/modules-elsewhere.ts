import type { CourseModules } from '@open-lms/contracts';
import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

type Modules = CourseModules['modules'];

/** Someone else reads the modules of a course and saves them changed. */
async function saveElsewhere(
  request: APIRequestContext,
  token: string,
  course: string,
  change: (modules: Modules) => Modules,
): Promise<void> {
  const url = `${MOCK_API_URL}/courses/${course}/modules`;
  const headers = { authorization: `Bearer ${token}` };
  const { revision, modules } = (await (
    await request.get(url, { headers })
  ).json()) as CourseModules;
  const next = change(modules).map(({ id, title, items }) => ({
    id,
    title,
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
    })),
  }));
  const response = await request.put(url, { headers, data: { revision, modules: next } });
  expect(response.ok(), 'mock API saved the modules').toBe(true);
}

/** Someone else moves a lesson to the end of another module. Both are given by name. */
export const moveLessonElsewhere = (
  request: APIRequestContext,
  token: string,
  { course, lesson, to }: { course: string; lesson: string; to: string },
): Promise<void> =>
  saveElsewhere(request, token, course, (modules) => {
    const moved = modules.flatMap(({ items }) => items.filter(({ title }) => title === lesson));
    return modules.map((module) => ({
      ...module,
      items: [
        ...module.items.filter(({ title }) => title !== lesson),
        ...(module.title === to ? moved : []),
      ],
    }));
  });

/** Someone else removes a module, given by name, with what is in it. */
export const removeModuleElsewhere = (
  request: APIRequestContext,
  token: string,
  { course, module }: { course: string; module: string },
): Promise<void> =>
  saveElsewhere(request, token, course, (modules) =>
    modules.filter(({ title }) => title !== module),
  );
