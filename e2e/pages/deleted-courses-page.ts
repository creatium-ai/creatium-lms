import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { controlCourses } from '../helpers/courses-api';
import { MOCK_API_PORT } from '../mock-api/personas';
import type { DeletedChange } from '../mock-api/deleted-courses';
import { CoursesPage, COURSES_PATH } from './courses-page';

export const DELETED_PATH = `${COURSES_PATH}/deleted`;
const API_URL = `http://localhost:${MOCK_API_PORT}`;

/** Page object for the deleted courses. */
export class DeletedCoursesPage {
  readonly courses: CoursesPage;

  constructor(private readonly page: Page) {
    this.courses = new CoursesPage(page);
  }

  open(query = ''): Promise<void> {
    return this.courses.open(`${DELETED_PATH}${query}`);
  }

  get title(): Locator {
    return this.courses.heading('Deleted courses');
  }

  row(name: string): Locator {
    return this.courses.main
      .getByRole('listitem')
      .filter({ has: this.page.getByRole('heading', { name, exact: true }) });
  }

  restore(name: string): Locator {
    return this.courses.button(`Restore ${name}`);
  }

  deleteNow(name: string): Locator {
    return this.courses.button(`Delete now: ${name}`);
  }

  get search(): Locator {
    return this.courses.main.getByRole('searchbox', { name: 'Search deleted courses by title' });
  }

  said(text: string | RegExp): Locator {
    return this.courses.main.getByRole('status').filter({ hasText: text });
  }
}

/** A course that was made and deleted before the test, by way of the API. Answers its id. */
export async function deletedCourse(
  request: APIRequestContext,
  token: string,
  title: string,
  change: DeletedChange = { daysAgo: 1 },
): Promise<string> {
  const headers = { authorization: `Bearer ${token}` };
  const made = await request.post(`${API_URL}/courses`, { headers, data: { title } });
  const { id } = (await made.json()) as { id: string };
  const gone = await request.delete(`${API_URL}/courses/${id}`, { headers });
  expect(gone.ok(), 'mock API deleted the course').toBe(true);
  await controlCourses(request, token, { op: 'deleted', id, ...change });
  return id;
}
