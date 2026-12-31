import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

test.beforeEach(async ({ request, signInAs }) => {
  await pickTheme(request, await signInAs('it-admin'), 'paper');
});

test('the light home shows one course, and opens another from its arrow', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('modules-learner');
  await learner.open('/learner');
  const active = learner.main.getByRole('region', { name: 'Active course' });
  await expect(active).toContainText('Sales onboarding');
  await expect(learner.main.getByText('Your other courses')).toHaveCount(0);
  await expect(learner.main.getByText('Data privacy basics')).toHaveCount(0);
  await active.getByRole('button', { name: 'Change course' }).click();
  await active.getByRole('link', { name: /^Data privacy basics/ }).click();
  await expect(active).toContainText('Data privacy basics');
});

test('the light home says once that no course is assigned, at every size', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('new-learner');
  await learner.open('/learner');
  const empty = learner.main.getByRole('heading', { name: 'No courses yet' });
  await atEverySize(page, () => expect(empty).toBeVisible());
  await expect(empty).toHaveCount(1);
  await expect(
    learner.main.getByText('Your courses show up here once they are assigned to you.'),
  ).toBeVisible();
  await expectNoA11yViolations(page);
});
