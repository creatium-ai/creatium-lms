import type {
  Course,
  DueDate,
  EnrolmentRulesPage,
  EnrolmentRuleTarget,
  MarkCompleteBody,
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

/** The courses whose name has these words in it, as another admin would list them. */
export async function coursesNamed(
  request: APIRequestContext,
  token: string,
  search: string,
): Promise<Course[]> {
  const response = await request.get(`${MOCK_API_URL}/courses`, {
    headers: { authorization: `Bearer ${token}` },
    params: { search },
  });
  expect(response.ok(), 'mock API listed the courses').toBe(true);
  return ((await response.json()) as { items: Course[] }).items;
}

/** Someone else uploads a picture for a course. */
export async function uploadCoverElsewhere(
  request: APIRequestContext,
  token: string,
  id: string,
  picture: Buffer,
): Promise<void> {
  const response = await request.put(`${MOCK_API_URL}/courses/${id}/picture`, {
    headers: { authorization: `Bearer ${token}` },
    data: { contentType: 'image/png', data: picture.toString('base64') },
  });
  expect(response.ok(), 'mock API took the picture').toBe(true);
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

/** Someone else publishes a course. */
export async function publishElsewhere(
  request: APIRequestContext,
  token: string,
  id: string,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/courses/${id}/publish`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.ok(), 'mock API published it').toBe(true);
}

/** Someone else takes a course back to a draft. */
export async function unpublishElsewhere(
  request: APIRequestContext,
  token: string,
  id: string,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/courses/${id}/unpublish`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.ok(), 'mock API unpublished it').toBe(true);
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

/** Someone else sets the day a person's access to a course ends, where none was set. */
export async function endAccessElsewhere(
  request: APIRequestContext,
  token: string,
  { course, person, endsAt }: { course: string; person: string; endsAt: string },
): Promise<void> {
  const response = await request.patch(`${MOCK_API_URL}/courses/${course}/enrolments/${person}`, {
    headers: { authorization: `Bearer ${token}` },
    data: { endsAt, endsAtWas: null },
  });
  expect(response.ok(), 'mock API saved the end').toBe(true);
}

/** Someone else marks a course as completed for a person, whatever is there. */
export async function markElsewhere(
  request: APIRequestContext,
  token: string,
  { course, person, mark }: { course: string; person: string; mark: MarkCompleteBody },
): Promise<void> {
  const path = `/courses/${course}/enrolments/${person}/completion`;
  const response = await request.put(`${MOCK_API_URL}${path}`, {
    headers: { authorization: `Bearer ${token}` },
    data: mark,
  });
  expect(response.ok(), 'mock API marked it').toBe(true);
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

/** Someone else gives a course to an audience, with a due date. */
export async function assignElsewhere(
  request: APIRequestContext,
  token: string,
  { course, ...rule }: { course: string; target: EnrolmentRuleTarget; due: DueDate },
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/courses/${course}/enrolment-rules`, {
    headers: { authorization: `Bearer ${token}` },
    data: rule,
  });
  expect(response.status(), 'mock API saved the rule').toBe(201);
}

/** Every course request the web app has made for one token, as "METHOD path?query". */
export async function courseRequests(request: APIRequestContext, token: string): Promise<string[]> {
  const response = await request.get(`${MOCK_API_URL}/__courses/log`, { params: { token } });
  expect(response.ok(), 'mock API answered').toBe(true);
  return ((await response.json()) as { log: string[] }).log;
}
