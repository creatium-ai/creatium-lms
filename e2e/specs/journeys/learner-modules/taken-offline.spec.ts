import { expect, test } from '../../../fixtures/learner';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

test.skip(noMockApi, 'signs in through the mock API');

test('a lesson of a completed course taken offline leads to no other lesson', async ({
  page,
  request,
  signInAs,
}) => {
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('modules-learner');
  await learner.open(`/courses/${MODULE_COURSES.grown}/items/${itemId('grown', 2)}`);
  await expect(learner.next).toBeVisible();
  await change(request, token, { action: 'unpublish', courseId: MODULE_COURSES.grown });
  await page.reload();

  await expect(learner.main.getByText('This course is no longer available.')).toBeVisible();
  await expect(learner.next).toHaveCount(0);
  await expect(learner.previous).toHaveCount(0);
  await expect(learner.outline).toHaveCount(0);
  await expectSound(page);
});
