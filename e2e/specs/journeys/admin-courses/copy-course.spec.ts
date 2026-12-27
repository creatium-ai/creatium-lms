import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const COPY = 'Copy course';
const COPIED = 'Copy of Joining the team';

test('a course is copied from its page, and the copy opens as a draft', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  await courses.openCourse(COURSES.divided);
  await courses.openTab('Details');
  if (isMobile) {
    await expectTouchTarget(courses.button(COPY), COPY);
  }
  await courses.button(COPY).press('Enter');

  await expect(courses.heading(COPIED)).toBeVisible();
  await expect(courses.main.getByText(/This is your copy/)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/courses\/[0-9a-f-]+$/);
  expect(page.url()).not.toContain(COURSES.divided);
  await expectSound(page);
  expect(await courseRequests(request, token)).toContain(`POST /courses/${COURSES.divided}/copy`);
});

test('a copy whose answer was lost is not made a second time', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  await courses.openCourse(COURSES.divided);
  await courses.openTab('Details');
  const answerAgain = await loseAnswers(page, new URL(page.url()).pathname);
  await courses.button(COPY).click();
  await expect(courses.main.getByText(/could not be reached/)).toBeVisible();
  await answerAgain();
  await courses.button(COPY).click();
  await expect(courses.heading(COPIED)).toBeVisible();

  const asked = (await courseRequests(request, token)).filter((line) => line.endsWith('/copy'));
  expect(asked).toHaveLength(2);
  await courses.open();
  await expect(courses.main.getByRole('link', { name: new RegExp(`^${COPIED}`) })).toHaveCount(1);
});

test('nor is it after the page was left and opened again', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.divided);
  await courses.openTab('Details');
  const answerAgain = await loseAnswers(page, new URL(page.url()).pathname);
  await courses.button(COPY).click();
  await expect(courses.main.getByText(/could not be reached/)).toBeVisible();
  await answerAgain();
  const copies = courses.main.getByRole('link', { name: new RegExp(`^${COPIED}`) });
  const toCourses = () => page.locator('a[href="/admin/courses"]:visible').first().click();

  // Without a load, which would start the tab afresh.
  await toCourses();
  await expect(copies).toHaveCount(1);
  await page.goBack();
  await expect(courses.heading('Joining the team')).toBeVisible();
  await courses.openTab('Details');
  await courses.button(COPY).click();
  await expect(courses.heading(COPIED)).toBeVisible();
  await toCourses();
  await expect(copies).toHaveCount(1);
});

test('the ways to change a course fit every size, with this one', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await atEverySize(page, async () => {
    await expect(courses.button(COPY)).toBeVisible();
    await expect(courses.button('Delete course')).toBeVisible();
  });
});
