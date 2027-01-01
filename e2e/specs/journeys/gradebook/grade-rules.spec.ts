import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin adds a pass grade, categories and a level, and reads them in the gradebook', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Grades', exact: true });
  const write = (name: string, value: string) =>
    card.getByRole('textbox', { name, exact: true }).fill(value);
  await card.getByRole('switch', { name: 'Give a course grade' }).click();
  await card.getByRole('button', { name: 'Change more grade settings' }).click();
  await write('Pass grade in percent', '70');
  await card.getByRole('button', { name: 'Add category' }).click();
  await write('Category 1', 'Practice');
  await card.getByRole('button', { name: 'Add category' }).click();
  await write('Category 2', 'Exams');
  await write('Weight of category 2', '3');
  await card.getByRole('combobox', { name: 'Category of Final test' }).click();
  await page.getByRole('option', { name: 'Exams' }).click();
  await expect(card.getByText('Counts 75%')).toBeVisible();
  await card.getByRole('button', { name: 'Add level' }).click();
  await write('Level 1', 'Developing');
  await expectSound(page);
  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(card.getByText('Grade settings saved.')).toBeVisible();
  await expect(card.getByText(/Pass at 70%, 2 categories, 1 level/)).toBeVisible();

  // A phone lists the people instead of the table.
  await page.setViewportSize({ width: 1280, height: 800 });
  await courses.open(`${REPORT_PATH}/${COURSES.crowded}/gradebook`);
  const table = courses.main.getByRole('table', { name: 'Scores by person and lesson' });
  await expect(table.getByRole('columnheader', { name: 'Exams' })).toBeVisible();
  // 90% counts once and 40% three times.
  await expect(table.getByText(/^5[23]%, Developing$/).first()).toBeVisible();
  await expectSound(page);
});
