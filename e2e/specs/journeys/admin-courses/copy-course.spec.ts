import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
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
