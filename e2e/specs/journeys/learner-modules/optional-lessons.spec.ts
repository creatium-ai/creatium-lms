import { expect, test } from '../../../fixtures/learner';
import { change } from '../../../helpers/learning';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

test('a learner finishes the course with an optional video left to watch', async ({
  page,
  request,
  signInAs,
  context,
}) => {
  const token = await signInAs('modules-learner');
  const courseId = MODULE_COURSES.onboarding;
  const learner = new LearnerModulesPage(page);
  for (const place of [2, 4, 5, 6]) {
    await change(request, token, {
      action: 'optional-item',
      courseId,
      itemId: itemId('onboarding', place),
    });
  }
  await learner.open('/courses/' + courseId + '/items/' + itemId('onboarding', 3));
  await learner.showItems();
  await expect(learner.outline).toContainText('1 of 2 done');
  await expect(learner.inOutline('Why price objections happen')).toContainText('Optional');
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    learner.button(/^Open the page/).click(),
  ]);
  await tab.close();
  await expect(
    learner.main.getByRole('status').filter({ hasText: 'Course completed' }),
  ).toBeVisible();
  await page.reload();
  await expect(learner.outline).toContainText('2 of 2 done');
});
