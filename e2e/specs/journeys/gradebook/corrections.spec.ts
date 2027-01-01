import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin corrects a score with a reason, and takes it back', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs('admin');
  await courses.open(`${REPORT_PATH}/${COURSES.crowded}/gradebook`);
  const table = courses.main.getByRole('table', { name: 'Scores by person and lesson' });
  await table.getByRole('button').first().click();
  await page.getByRole('button', { name: 'Details of Safety quiz' }).click();
  const score = page.getByRole('dialog');
  await expect(score.getByText('Score from the lesson')).toBeVisible();
  await score.getByRole('button', { name: 'Save score' }).click();
  await expect(score.getByText('Say why, in a few words.')).toBeVisible();
  await score.getByLabel('New score, 0 to 100').fill('77');
  await score.getByLabel('Reason').fill('Marked again after a talk');
  await score.getByRole('button', { name: 'Save score' }).click();
  await expect(score.getByText('Saved.')).toBeVisible();
  await expect(score.getByText('Mock trainer')).toBeVisible();
  await expectSound(page);

  await score.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('dialog').getByText('77%, corrected')).toBeVisible();
  await page.getByRole('button', { name: 'Details of Safety quiz' }).click();
  await score.getByLabel('Reason').fill('The wrong person');
  await score.getByRole('button', { name: 'Use the score from the lesson' }).click();
  await expect(score.getByText('Correction taken back')).toBeVisible();
  await expect(score.getByText('Marked again after a talk')).toBeVisible();
});
