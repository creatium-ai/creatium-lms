import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

test.describe('Courses and Progress in Atlas', () => {
  test.beforeEach(async ({ request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), 'atlas');
    await signInAs('modules-learner');
  });

  test('the courses fit at every size, and another one becomes the active one', async ({
    page,
  }) => {
    const learner = new LearnerPage(page);
    await learner.open();
    await expect(learner.heading('Courses')).toBeVisible();
    await atEverySize(page, () => expect(learner.rows.first()).toBeVisible());
    await page.setViewportSize({ width: 390, height: 844 });
    const pin = learner.button(/^Make active: /).first();
    await expectTouchTarget(pin, 'Make active');
    const title = ((await pin.getAttribute('aria-label')) ?? '').replace('Make active: ', '');
    await pin.press('Enter');
    await expect(learner.activeCourse).toContainText(title);
    await expect(learner.activeCourse.getByRole('link')).toBeFocused();
  });

  test('narrows to the completed ones, and opens one', async ({ page }) => {
    const learner = new LearnerPage(page);
    await learner.open();
    await learner.button('Completed').click();
    await learner.link('Data privacy basics').click();
    await expect(learner.heading('Data privacy basics')).toBeVisible();
  });

  test('the progress fits at every size', async ({ page }) => {
    const learner = new LearnerPage(page);
    await learner.open('/analytics');
    await expect(learner.heading('Progress')).toBeVisible();
    await atEverySize(page, () =>
      expect(learner.message('Courses completed each month')).toBeVisible(),
    );
  });
});
