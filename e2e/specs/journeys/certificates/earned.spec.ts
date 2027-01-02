import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations, untilStill } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test('a finished course opens its certificate, which is saved as a PDF', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.openCourse(MODULE_COURSES.grown);
  await learner.main.getByRole('button', { name: 'Certificate' }).click();

  const dialog = page.getByRole('dialog', { name: 'Certificate' });
  await expect(dialog.getByText('Data privacy basics')).toBeVisible();
  await expect(dialog.getByText('8 December 2026')).toBeVisible();
  await expect(dialog.getByText('Valid', { exact: true })).toBeVisible();
  await untilStill(page);
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);

  const [file] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('certificate.pdf');
  await expect(dialog.getByText('Download started.')).toBeVisible();
});

test('a course that is not finished offers none', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.openCourse(MODULE_COURSES.onboarding);
  await expect(learner.main.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(learner.main.getByRole('button', { name: 'Certificate' })).toHaveCount(0);
});
