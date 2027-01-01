import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { launchElsewhere, stored } from '../../../helpers/learning';
import { holdAnswers, loseAnswers } from '../../../helpers/lose-answers';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

const CONFIRMING = '/learner-api/me/attempts/*/complete';
const SAVING_A_RESULT = '/learner-api/me/launches/*/result';
const FINISHED = 'I have finished';
const HANDBOOK = 'Staff handbook';
const COACH = 'Giving feedback';

/** The course as it is opened from the list, which the browser then keeps for Back. */
async function openedFromList(page: Page, title: string): Promise<LearnerPage> {
  const learner = new LearnerPage(page);
  await learner.open();
  await learner.courseLink(title).click();
  await expect(learner.heading(title)).toBeVisible();
  return learner;
}

async function backToList(page: Page, learner: LearnerPage): Promise<void> {
  await page.goBack();
  await expect(learner.heading('My courses')).toBeVisible();
}

test('a lost finish and unreadable progress leave the outcome open until Back', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('learner');
  await launchElsewhere(request, token, COURSE_IDS.handbook);
  const learner = await openedFromList(page, HANDBOOK);
  await loseAnswers(page, CONFIRMING);
  await page.route(
    `**/learner-api/me/courses/${COURSE_IDS.handbook}`,
    (route) => route.fulfill({ contentType: 'text/html', body: '' }),
    { times: 1 },
  );
  await learner.button(FINISHED).click();
  await expect(learner.main.getByText('We could not confirm completion. Try again.')).toBeVisible();
  await expect(learner.button(FINISHED)).toBeEnabled();
  const saved = await stored(request, token, COURSE_IDS.handbook);
  expect(saved.completedAt).toBeTruthy();
  expect(saved.calls.complete).toBe(1);
  await backToList(page, learner);
  await expect(learner.row(HANDBOOK)).toContainText('Completed');
});

test('a finish whose answer is lost is shown as finished, here and after Back', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('learner');
  await launchElsewhere(request, token, COURSE_IDS.handbook);
  const learner = await openedFromList(page, HANDBOOK);
  await loseAnswers(page, CONFIRMING);
  await learner.button(FINISHED).click();
  await expect(learner.completed).toBeVisible();
  await expect(learner.main.getByText(/did not save/)).toHaveCount(0);
  expect((await stored(request, token, COURSE_IDS.handbook)).calls.complete).toBe(1);
  await backToList(page, learner);
  await expect(learner.row(HANDBOOK)).toContainText('Completed');
});

test('a learner who goes back before the answer finds the course finished', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('learner');
  await launchElsewhere(request, token, COURSE_IDS.handbook);
  const learner = await openedFromList(page, HANDBOOK);
  const { isDone, letGo } = await holdAnswers(page, CONFIRMING);
  await learner.button(FINISHED).click();
  await isDone;
  await backToList(page, learner);
  letGo();
  await expect(learner.row(HANDBOOK)).toContainText('Completed');
});

test('a coach that was left is started, and finished once its result is saved', async ({
  page,
  signInAs,
}) => {
  await signInAs('learner');
  const learner = await openedFromList(page, COACH);
  const coach = page.frameLocator(`iframe[title="${COACH}"]`);

  await test.step('left in the middle', async () => {
    await learner.button('Start coaching').click();
    await expect(coach.getByText('Ready with your context')).toBeVisible();
    await backToList(page, learner);
    await expect(learner.row(COACH)).toContainText('In progress');
  });
  await test.step('left while the result is on its way', async () => {
    await learner.courseLink(COACH).click();
    await learner.button('Start coaching').click();
    const { isDone, letGo } = await holdAnswers(page, SAVING_A_RESULT);
    await coach.getByRole('button', { name: 'End the session' }).click();
    await isDone;
    await backToList(page, learner);
    letGo();
    await expect(learner.row(COACH)).toContainText('Completed');
  });
});
