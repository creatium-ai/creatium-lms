// Lessons with a day to come stay in their place, say the day, and do not open before it.
import { expect, test } from '../../../fixtures/learner';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const COURSE = MODULE_COURSES.onboarding;
const LESSONS = [1, 2, 3, 4, 5, 6];

test.skip(noMockApi, 'signs in through the mock API');
test.use({ timezoneId: 'America/New_York' });

test('a learner reads when closed lessons open', async ({ page, request, signInAs }) => {
  const token = await signInAs('modules-learner');
  const learner = new LearnerModulesPage(page);
  for (const place of LESSONS) {
    await change(request, token, {
      action: 'opens-at',
      courseId: COURSE,
      itemId: itemId('onboarding', place),
      opensAt: `2095-01-0${place}T15:00:00.000Z`,
    });
  }

  await test.step('the course says when the next lesson opens, in place of its button', async () => {
    await page.goto(`/courses/${COURSE}`);
    await expect(learner.main.getByText(/Next lesson opens Jan \d, 2095/).first()).toBeVisible();
    await expect(learner.main.getByRole('link', { name: /^(Start|Continue)$/ })).toHaveCount(0);
  });

  await test.step('the address of a closed lesson says the same', async () => {
    await page.goto(`/courses/${COURSE}/items/${itemId('onboarding', 3)}`);
    await expect(learner.main.getByText('Opens Jan 3, 2095').first()).toBeVisible();
    await expect(learner.button(/^Open the page/)).toHaveCount(0);
  });
});
