import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { askFeedback } from '../../../helpers/survey-api';
import { COURSE_IDS } from '../../../mock-api/courses';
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
