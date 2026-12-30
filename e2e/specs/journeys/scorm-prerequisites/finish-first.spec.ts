import { expect, test } from '../../../fixtures/learner';
import { change } from '../../../helpers/learning';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectTouchTarget } from '../../../helpers/targets';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

test('finishing the required package lesson makes the next lesson available', async ({
  page,
  request,
  signInAs,
}) => {
  const learner = new LearnerModulesPage(page);
  const courseId = MODULE_COURSES.onboarding;
  await change(request, await signInAs('modules-learner'), { action: 'prerequisite', courseId });
  await learner.open('/courses/' + courseId + '/items/' + itemId('onboarding', 5));
  await expect(learner.main).toContainText('Opens when you pass or complete "Pricing game"');
  const go = learner.link('Go to Pricing game');
  await expectTouchTarget(go, 'Open the prerequisite');
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await go.click();
  await learner.start('Start the lesson');
  await expect(learner.next).toHaveCount(0);
  await learner.inLesson('Finish the lesson').click();
  await expect(learner.next).toHaveAccessibleName('Next lesson: Renewal call', { timeout: 15000 });
  await learner.next.click();
  await expect(learner.heading('Renewal call')).toBeVisible();
});
