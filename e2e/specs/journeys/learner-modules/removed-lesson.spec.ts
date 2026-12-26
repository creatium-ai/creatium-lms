import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { change } from '../../../helpers/learning';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

const HANDBOOK = {
  courseId: MODULE_COURSES.onboarding,
  itemId: itemId('onboarding', 6),
};
const GONE = 'This lesson is not in the course';
const SAVE_WITHIN = { timeout: 15_000 };

/** Once a lesson has begun, the page is read again. What is taken out before that is gone from it. */
async function readAgain(page: Page): Promise<void> {
  const answer = await page.waitForResponse((response) => {
    const headers = response.request().headers();
    return (
      new URL(response.url()).pathname.endsWith(HANDBOOK.itemId) &&
      headers['rsc'] !== undefined &&
      headers['next-router-prefetch'] === undefined
    );
  });
  await answer.finished();
}

test('a lesson taken out while someone does it: the rest of the course goes on', async ({
  context,
  request,
  pageExpecting,
  signInAs,
}) => {
  const page = await pageExpecting([/404/]);
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('modules-learner');
  await learner.open(`/courses/${HANDBOOK.courseId}/items/${HANDBOOK.itemId}`);
  const isRead = readAgain(page);
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    learner.button(/^Open the page/).click(),
  ]);
  await tab.close();
  await expect(learner.button('I have finished')).toBeVisible(SAVE_WITHIN);
  await isRead;

  await test.step('"I have finished" says that this lesson is gone, not the course', async () => {
    await change(request, token, { action: 'remove-item', ...HANDBOOK });
    await learner.button('I have finished').click();
    await expect(learner.message(GONE)).toBeVisible();
    expect(await learner.focusIsOn(GONE)).toBe(true);
    await expectNoA11yViolations(page);
  });

  await test.step('the message is over once they go on to another lesson', async () => {
    await learner.link('Back to Sales onboarding').click();
    await expect(learner.details).toContainText('1 of 5 lessons done');
    await learner.openModule('The basics');
    await learner.main.getByRole('link', { name: /Our pricing page/ }).click();
    await expect(learner.heading('Our pricing page')).toBeVisible();
    await expect(learner.message(GONE)).toHaveCount(0);
  });
});
