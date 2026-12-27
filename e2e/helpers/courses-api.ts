import type {
  CourseModules,
  DueDate,
  EnrolmentRulesPage,
  UpdateCourseBody,
} from '@open-lms/contracts';
import { expect, type APIRequestContext } from '@playwright/test';
import type { CoursesControl } from '../mock-api/admin-courses';
import { MOCK_API_PORT } from '../mock-api/personas';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

/** Makes the mock API's course routes fail for one test, or deletes a course behind its back. */
export async function controlCourses(
  request: APIRequestContext,
  token: string,
  command: CoursesControl,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/__courses/control`, {
    params: { token },
    data: command,
  });
  expect(response.ok(), 'mock API took the command').toBe(true);
}

/** Someone else gives a category another name. */
export async function renameElsewhere(
  request: APIRequestContext,
  token: string,
  names: { from: string; to: string },
): Promise<void> {
  const response = await request.patch(`${MOCK_API_URL}/course-categories`, {
    headers: { authorization: `Bearer ${token}` },
    data: names,
  });
  expect(response.ok(), 'mock API renamed it').toBe(true);
}

/** Someone else changes a course. */
export async function changeElsewhere(
  request: APIRequestContext,
  token: string,
  id: string,
  changes: UpdateCourseBody,
): Promise<void> {
  const response = await request.patch(`${MOCK_API_URL}/courses/${id}`, {
    headers: { authorization: `Bearer ${token}` },
    data: changes,
  });
  expect(response.ok(), 'mock API changed it').toBe(true);
}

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

/** Someone else gives a person another due date in a course, or takes it away. */
export async function redateElsewhere(
  request: APIRequestContext,
  token: string,
  { course, person, due }: { course: string; person: string; due: DueDate },
): Promise<void> {
  const response = await request.patch(`${MOCK_API_URL}/courses/${course}/enrolments/${person}`, {
    headers: { authorization: `Bearer ${token}` },
    data: { due },
  });
  expect(response.ok(), 'mock API saved the due date').toBe(true);
}

/** Someone else gives the one group or team that has a course another due date. */
export async function redateRuleElsewhere(
  request: APIRequestContext,
  token: string,
  { course, due }: { course: string; due: DueDate },
): Promise<void> {
  const rules = `${MOCK_API_URL}/courses/${course}/enrolment-rules`;
  const headers = { authorization: `Bearer ${token}` };
  const listed = (await (await request.get(rules, { headers })).json()) as EnrolmentRulesPage;
  expect(listed.items, 'the course has one rule').toHaveLength(1);
  const response = await request.patch(`${rules}/${listed.items[0]?.id}`, {
    headers,
    data: { due },
  });
  expect(response.ok(), 'mock API saved the due date').toBe(true);
}

/** Every course request the web app has made for one token, as "METHOD path?query". */
export async function courseRequests(request: APIRequestContext, token: string): Promise<string[]> {
  const response = await request.get(`${MOCK_API_URL}/__courses/log`, { params: { token } });
  expect(response.ok(), 'mock API answered').toBe(true);
  return ((await response.json()) as { log: string[] }).log;
}
