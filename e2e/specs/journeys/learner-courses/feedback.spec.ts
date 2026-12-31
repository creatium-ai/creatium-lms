import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { atEverySize } from '../../../helpers/every-size';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { askFeedback } from '../../../helpers/survey-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSE_IDS } from '../../../mock-api/courses';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const TITLE = 'How was this course?';

test('a learner is asked once after a course, and told that no name is shown', async ({
  page,
  signInAs,
  request,
}) => {
  const learner = new LearnerPage(page);
  const token = await signInAs('finished-learner');
  await askFeedback(request, token, { courseId: COURSE_IDS.conduct, state: 'asked' });
  await learner.openCourse(COURSE_IDS.conduct);
  await expect(learner.message(TITLE)).toBeVisible();
  await expect(learner.main.getByText('Your answers are shown without your name.')).toBeVisible();

  // By keyboard: the arrow keys move between the stars, as in any group of radio buttons.
  await learner.main.getByRole('radio', { name: '3 stars' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(learner.main.getByRole('radio', { name: '4 stars' })).toBeChecked();
  await learner.button('Send').click();
  await expect(learner.main.getByText('Thank you.')).toBeVisible();

  await learner.openCourse(COURSE_IDS.conduct);
  await expect(learner.main.getByText('Course completed')).toBeVisible();
  await expect(learner.message(TITLE)).toHaveCount(0);
});

test('the questions fit every size', async ({ page, signInAs, request, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const learner = new LearnerPage(page);
  const token = await signInAs('finished-learner');
  await askFeedback(request, token, { courseId: COURSE_IDS.conduct, state: 'asked' });
  await learner.openCourse(COURSE_IDS.conduct);
  await atEverySize(page, () => expect(learner.button('Send')).toBeVisible());
});

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`after the last lesson of a course in ${theme}, nothing lies over the questions`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    const courseId = MODULE_COURSES.grown;
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('modules-learner');
    // The lesson that was added later goes, so all that is left is done.
    await change(request, token, { action: 'remove-item', courseId, itemId: itemId('grown', 3) });
    await askFeedback(request, token, { courseId, state: 'asked' });
    await learner.open(`/courses/${courseId}/items/${itemId('grown', 2)}`);

    await expect(learner.message(TITLE)).toBeVisible();
    // The questions come after the lesson and never take its place.
    await expect(learner.main.getByText('Open the page again')).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    // On a phone the way back to the lesson before stands in the page, not over the form.
    for (const step of await learner.main.locator('[data-in-reach]').all()) {
      await expect(step).toHaveCSS('position', 'static');
    }
    await expectTouchTarget(learner.main.getByRole('radio', { name: '4 stars' }), '4 stars');
    await learner.main.getByRole('radio', { name: 'Just right' }).check();
    await learner.button('Send').click();
    await expect(learner.main.getByText('Thank you.')).toBeVisible();
  });
}
