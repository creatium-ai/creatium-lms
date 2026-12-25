import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CoursesPage, COURSES_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

// The mock API's cursor for "start at the thousandth".
const PAST_END = 'MTAwMA';

test('a page past the end says so and leads back', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.open(`${COURSES_PATH}?after=${PAST_END}`);

  await expect(page.getByText('This page is empty')).toBeVisible();
  await expectSound(page);
  await page.getByRole('link', { name: 'Go to the first page' }).click();
  await expect(page).toHaveURL(new RegExp(`${COURSES_PATH}$`));
});
