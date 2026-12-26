import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { changeElsewhere, controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { COURSES_PATH, CoursesPage } from '../../../pages/courses-page';

const ID = COURSES.link;
const THEIRS = 'Price talks, second edition';
const LONG =
  `${'Donaudampfschifffahrtsgesellschaft'.repeat(3)} ${'and price talks '.repeat(5)}`.trim();

test.skip(noMockApi, 'signs in through the mock API');

/** The form of a course is open, and someone else gives the course another name. */
async function openThenRename(
  { page, request }: { page: Page; request: APIRequestContext },
  token: string,
  title = THEIRS,
): Promise<CoursesPage> {
  const courses = new CoursesPage(page);
  await courses.open(`${COURSES_PATH}/${ID}/edit`);
  await changeElsewhere(request, token, ID, { title });
  return courses;
}

test('a new name someone else gave stays when only the description was changed', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = await openThenRename({ page, request }, await signInAs('admin'));
  await courses.field('Description').fill('How to talk about price');
  await courses.button('Save changes').click();
  await expect(courses.heading(THEIRS)).toBeVisible();
  await courses.openTab('Details');
  await expect(courses.details.getByText('How to talk about price')).toBeVisible();
});

test('two new names: the second person is told, and saves on purpose', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = await openThenRename({ page, request }, await signInAs('admin'), LONG);
  await courses.field('Course name').fill('My price talks');
  await courses.button('Save changes').click();
  const message = courses.main.getByRole('alert');
  await expect(message).toContainText('Someone else changed this course meanwhile');
  await expect(message).toContainText('Course name is now “Donau');
  await expectClearOfTabs(message);
  await expect(courses.field('Course name')).toHaveValue('My price talks');
  await expectSound(page);

  await courses.button('Save changes').click();
  await expect(courses.heading('My price talks')).toBeVisible();
});

test('an uploaded video someone else replaced is named before a link goes over it', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('admin');
  const courses = new CoursesPage(page);
  await courses.open(`${COURSES_PATH}/${COURSES.uploaded}/edit`);
  const fileName = 'warehouse-safety-second-edition.mp4';
  await controlCourses(request, token, { op: 'replace_file', id: COURSES.uploaded, fileName });
  await courses.field('Address').fill('https://mine.example.org/safety.mp4');
  await courses.field('Minutes').fill('9');
  await courses.button('Save changes').click();
  const message = courses.main.getByRole('alert');
  await expect(message).toContainText(`What it opens is now “${fileName}”, an uploaded video`);
  await expectClearOfTabs(message);
  await expect(courses.field('Address')).toHaveValue('https://mine.example.org/safety.mp4');

  await courses.button('Save changes').click();
  await expect(courses.heading('Warehouse safety')).toBeVisible();
});

test('the message fits every size with a long name', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.slow();
  const courses = await openThenRename({ page, request }, await signInAs('admin'), LONG);
  await courses.field('Course name').fill('My price talks');
  await courses.button('Save changes').click();
  await expect(courses.main.getByRole('alert')).toContainText('Course name is now “Donau');
  await atEverySize(page, async () => {
    await expect(courses.main.getByRole('alert')).toBeVisible();
  });
});
