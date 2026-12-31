import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin turns certificates on for a course, for two years', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Certificate' });
  const turn = card.getByRole('switch', { name: 'Issue certificates' });
  await expect(turn).not.toBeChecked();

  await turn.click();
  await card.getByRole('combobox', { name: /Valid for/ }).click();
  await page.getByRole('option', { name: '2 years' }).click();
  await card.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('dialog', { name: 'Certificate preview' });
  await expect(preview.getByText('12 March 2028')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);

  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(card.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await expectSound(page);

  await page.reload();
  await courses.openTab('Details');
  await expect(turn).toBeChecked();
  await expect(card.getByRole('combobox', { name: /Valid for/ })).toContainText('2 years');
});
