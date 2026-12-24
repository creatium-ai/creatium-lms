import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

test('someone given courses through a learning path sees the courses, not the path', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('path-learner');
  await learner.open();
  await expect(learner.row('Working at height').first()).toBeVisible();
  await expect(learner.main.getByRole('region', { name: 'Your first month' })).toHaveCount(0);
  await expect(learner.main.getByText(/learning path/i)).toHaveCount(0);
});
