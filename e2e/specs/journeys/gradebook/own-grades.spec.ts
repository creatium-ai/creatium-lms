import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test('a learner sees what counts and their own grade', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.openCourse(MODULE_COURSES.grown);
  const grades = learner.main.getByRole('region', { name: 'Grades' });
  await expect(grades.getByText('90% so far')).toBeVisible();
  await expect(grades.getByText('Counts 75%. Changed by your trainer')).toBeVisible();
  await expect(grades.getByText(/You need 70% to pass\. Still to be scored/)).toBeVisible();
  await expect(grades.getByText('No score yet')).toBeVisible();
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
});

test('a course without grades shows none', async ({ page, signInAs }) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.openCourse(MODULE_COURSES.onboarding);
  await expect(learner.main.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(learner.main.getByRole('region', { name: 'Grades' })).toHaveCount(0);
});
