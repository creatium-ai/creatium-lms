import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { CoursesPage, COURSES_PATH, REPORT_PATH } from '../../../pages/courses-page';

const OLD_ID = '99999999-9999-4999-8999-999999999901';

test.skip(noMockApi, 'signs in through the mock API');

test('old addresses of learning paths lead to the courses and to Analytics', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  for (const [section, lands] of [
    [COURSES_PATH, 'Your courses'],
    [REPORT_PATH, 'Analytics'],
  ] as const) {
    for (const old of [`${section}/paths`, `${section}/paths/${OLD_ID}`]) {
      await courses.open(old);
      await expect(page).toHaveURL(new RegExp(`${section}$`));
      await expect(courses.heading(lands)).toBeVisible();
    }
  }
  await expect(courses.main.getByText(/learning path/i)).toHaveCount(0);
});
