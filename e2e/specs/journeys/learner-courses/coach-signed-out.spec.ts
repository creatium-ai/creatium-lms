import type { APIRequestContext, FrameLocator, Page } from '@playwright/test';
import { ACCESS_TOKEN_COOKIE } from '../../../fixtures/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { change, launchCoachElsewhere, stored } from '../../../helpers/learning';
import { loseAnswers } from '../../../helpers/lose-answers';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

const COACH = 'Giving feedback';
const REFUSED = [/HTTP 40[134]: /, /status of 40[134]/];
const SAVE_AGAIN = 'Save again';
const SCORE = 'Practice score: 80%';

interface Held {
  learner: LearnerPage;
  coach: FrameLocator;
}

/** A session that is over, with a sign-in that ended before its result was saved. */
async function heldResult(page: Page, request: APIRequestContext, token: string): Promise<Held> {
  const learner = new LearnerPage(page);
  const coach = page.frameLocator(`iframe[title="${COACH}"]`);
  await learner.openCourse(COURSE_IDS.feedback);
  await learner.button('Start coaching').click();
  await expect(coach.getByText('Ready with your context')).toBeVisible();
  await change(request, token, { action: 'expire' });
  await coach.getByRole('button', { name: 'End the session' }).click();
  await expect(learner.main.getByText(/sign-in ended before your result/)).toBeVisible();
  return { learner, coach };
}

/**
 * With the keyboard: the button goes away as soon as it is pressed. After a click Playwright can
 * find nothing where it was, take the click for a miss and wait for a button that is gone.
 */
const saveAgain = (learner: LearnerPage): Promise<void> =>
  learner.button(SAVE_AGAIN).press('Enter');

test.describe('a coaching result whose sign-in ended', () => {
  test('is saved after a new sign-in in another tab, once', async ({
    context,
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(REFUSED);
    const token = await signInAs('learner');
    const { learner, coach } = await heldResult(page, request, token);

    await test.step('it is kept on the page, and in no storage', async () => {
      await expect(coach.getByText('The session is over')).toBeVisible();
      await expect(learner.button(SAVE_AGAIN)).toBeInViewport({ ratio: 1 });
      await expectNoA11yViolations(page);
      await expectNoHorizontalOverflow(page);
      const kept = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
      expect(kept).not.toMatch(/score|launch/i);
    });
    await test.step('the sign-in opens beside it, and comes back to the list', async () => {
      const opened = context.waitForEvent('page');
      await learner.main.getByRole('link', { name: 'Sign in in a new tab' }).click();
      const signIn = await opened;
      await signIn.waitForURL(/openid-connect\/auth/);
      await signIn.close();
    });
    await test.step('an answer that got lost can be asked for again', async () => {
      await change(request, token, { action: 'restore' });
      const letThrough = await loseAnswers(page, '/learner-api/me/launches/*/result');
      await saveAgain(learner);
      await expect(
        learner.main.getByText(/We could not confirm your result was saved/),
      ).toBeVisible();
      const { completedAt } = await stored(request, token, COURSE_IDS.feedback);
      expect(completedAt).not.toBeNull();
      await letThrough();
      await saveAgain(learner);
      await expect(learner.completed).toBeVisible();
      await expect(learner.button('Close')).toBeFocused();
      await expect(learner.main.getByText(SCORE)).toBeVisible();
      expect((await stored(request, token, COURSE_IDS.feedback)).completedAt).toBe(completedAt);
    });
  });

  test('is never saved for somebody else who signed in, nor shown to them', async ({
    baseURL,
    context,
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(REFUSED);
    const first = await signInAs('learner');
    const { learner } = await heldResult(page, request, first);
    const other = await signInAs('manager');
    await saveAgain(learner);
    await expect(learner.main.getByText(/somebody else is signed in now/)).toBeVisible();
    await expect(learner.main.getByText(SCORE)).toHaveCount(0);
    await expect(learner.completed).toHaveCount(0);
    expect((await stored(request, other, COURSE_IDS.feedback)).completedAt).toBeNull();

    await change(request, first, { action: 'restore' });
    await context.addCookies([{ name: ACCESS_TOKEN_COOKIE, value: first, url: baseURL }]);
    await saveAgain(learner);
    await expect(learner.main.getByText(SCORE)).toBeVisible();
    expect((await stored(request, other, COURSE_IDS.feedback)).completedAt).toBeNull();
  });

  test('says that the course may have been started again meanwhile', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(REFUSED);
    const token = await signInAs('learner');
    const { learner } = await heldResult(page, request, token);
    await change(request, token, { action: 'restore' });
    await launchCoachElsewhere(request, token, COURSE_IDS.feedback);
    await saveAgain(learner);
    await expect(learner.main.getByText(/started again since/)).toBeVisible();
    expect((await stored(request, token, COURSE_IDS.feedback)).completedAt).toBeNull();
  });

  test('says so when the course has closed meanwhile, and offers no more saving', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    const page = await pageExpecting(REFUSED);
    const token = await signInAs('learner');
    const { learner } = await heldResult(page, request, token);
    await change(request, token, { action: 'restore' });
    await change(request, token, { action: 'remove', courseId: COURSE_IDS.feedback });
    await saveAgain(learner);
    await expect(learner.main.getByText(/has closed for you/)).toBeVisible();
    await expect(learner.button(SAVE_AGAIN)).toHaveCount(0);
    await learner.button('Close').click();
    // Said by this page, or by the one the server draws anew: whichever comes last stays.
    const notEnrolled = { level: 1, name: /^You are (no longer|not) enrolled in this course$/ };
    await expect(learner.main.getByRole('heading', notEnrolled)).toBeVisible();
  });

  test('is asked about before the page is closed', async ({ pageExpecting, request, signInAs }) => {
    const page = await pageExpecting(REFUSED);
    await heldResult(page, request, await signInAs('learner'));
    const asked = page.waitForEvent('dialog');
    const reloading = page.reload().catch(() => null);
    const dialog = await asked;
    expect(dialog.type()).toBe('beforeunload');
    await dialog.accept();
    await reloading;
  });
});
