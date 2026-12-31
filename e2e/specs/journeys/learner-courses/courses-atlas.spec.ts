import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';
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

  test('narrows to those in progress, and opens one', async ({ page }) => {
    const learner = new LearnerPage(page);
    await learner.open();
    await expect(learner.link('Your first day')).toBeVisible();
    await learner.button('In progress').click();
    await expect(learner.link('Your first day')).toHaveCount(0);
    // Finished once, but it has a new lesson.
    await learner.link('Data privacy basics').click();
    await expect(learner.heading('Data privacy basics')).toBeVisible();
  });

  test('the progress fits at every size', async ({ page }) => {
    const learner = new LearnerPage(page);
    await learner.open('/analytics');
    await expect(learner.heading('Progress')).toBeVisible();
    await atEverySize(page, async () => {
      await openRow(page, 'Finished by month');
      await expect(learner.message('Courses completed each month')).toBeVisible();
    });
  });

  test('says in the middle that there are no courses yet', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('new-learner');
    await learner.open('/analytics');
    const none = learner.main.getByRole('heading', { name: 'No courses yet' });
    await expect(none).toHaveCSS('text-align', 'center');
  });
});
