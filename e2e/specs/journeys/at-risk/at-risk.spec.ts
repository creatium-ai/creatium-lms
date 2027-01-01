import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

const TITLE = 'May not finish in time';
const LIST = 'People who may not finish in time';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin finds who may not finish in time, with the reason', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs('admin');
  await courses.open(REPORT_PATH);
  await courses.main.getByRole('link', { name: TITLE }).click();
  await expect(courses.main.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  const table = courses.main.getByRole('table', { name: LIST });
  const row = table.getByRole('row').filter({ hasText: 'Data privacy' }).first();
  await expect(row.getByText(/^No activity for \d+ days$/)).toBeVisible();
  await expect(courses.main.getByText(/Learners do not see this list/)).toBeVisible();
  await expectSound(page);

  await row.getByRole('link').click();
  await expect(courses.main.getByRole('heading', { level: 1, name: 'Data privacy' })).toBeVisible();
});

test('on a phone each person stands with the course and the reason', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('admin');
  await courses.open(`${REPORT_PATH}/at-risk`);
  const first = courses.main.getByRole('list', { name: LIST }).getByRole('link').first();
  await expect(first).toContainText(/Data privacy, due .*No activity for \d+ days/);
  await expectSound(page);
});
