import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin weighs two lessons, then reads and saves the gradebook', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Grades' });
  await card.getByRole('switch', { name: 'Give a course grade' }).click();
  await card.getByRole('textbox', { name: 'Weight of Final test' }).fill('3');
  await expect(card.getByText('Counts 75%')).toBeVisible();
  await expect(card.getByText(/People already have scores here/)).toBeVisible();
  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(card.getByText('Grade settings saved.')).toBeVisible();
  await expectSound(page);

  // A phone lists the people instead, as the next journey checks.
  await page.setViewportSize({ width: 1280, height: 800 });
  await courses.open(`${REPORT_PATH}/${COURSES.crowded}`);
  await courses.main.getByRole('link', { name: 'Gradebook' }).click();
  await expect(courses.main.getByRole('heading', { level: 1, name: 'Gradebook' })).toBeVisible();
  const table = courses.main.getByRole('table', { name: 'Scores by person and lesson' });
  await expect(table.getByRole('columnheader', { name: 'Course grade' })).toBeVisible();
  // 90% counts once and 40% three times: 52.5%, never rounded up.
  await expect(table.getByText('52%').first()).toBeVisible();
  await expect(table.getByText('No score yet').first()).toBeVisible();
  await expectSound(page);

  const [file] = await Promise.all([
    page.waitForEvent('download'),
    courses.main.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^Gradebook.*\.csv$/);
});

test('on a phone each person opens with their scores', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs('admin');
  await courses.open(`${REPORT_PATH}/${COURSES.crowded}/gradebook`);
  const list = courses.main.getByRole('list', { name: 'Scores by person and lesson' });
  await list.getByRole('button').first().click();
  const person = page.getByRole('dialog', { name: /^Scores of / });
  await expect(person.getByText('Safety quiz')).toBeVisible();
  await expectSound(page);
});
