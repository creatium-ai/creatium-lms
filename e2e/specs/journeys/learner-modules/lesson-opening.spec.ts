// Lessons with a day to come stay in their place, say the day, and do not open before it.
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const COURSE = MODULE_COURSES.onboarding;
const TITLE = 'Sales onboarding';
const HOME = `/learner?course=${COURSE}`;
const LESSONS = [1, 2, 3, 4, 5, 6];

test.skip(noMockApi, 'signs in through the mock API');
test.use({ timezoneId: 'America/New_York' });

async function closeAll(request: APIRequestContext, token: string): Promise<void> {
  for (const place of LESSONS) {
    await change(request, token, {
      action: 'opens-at',
      courseId: COURSE,
      itemId: itemId('onboarding', place),
      opensAt: `2095-01-0${place}T15:00:00.000Z`,
    });
  }
}

for (const look of ['atlas', 'paper', 'studio'] as const) {
  test(`the home says when the next lesson opens in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    await closeAll(request, await signInAs('modules-learner'));
    const main = page.getByRole('main');
    // In Room the course also stands first on the page with all courses.
    const paths = look === 'studio' ? [HOME, `/courses?course=${COURSE}`] : [HOME];
    for (const path of paths) {
      await page.goto(path);
      await expect(main.getByText(/Next lesson opens Jan \d, 2095/).first()).toBeVisible();
      await expect(main.getByRole('link', { name: `Open ${TITLE}`, exact: true })).toBeVisible();
      await expect(main.getByRole('link', { name: `Continue ${TITLE}` })).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
    }
  });
}

test('a learner reads when closed lessons open', async ({ page, request, signInAs }) => {
  const token = await signInAs('modules-learner');
  const learner = new LearnerModulesPage(page);
  await closeAll(request, token);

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
