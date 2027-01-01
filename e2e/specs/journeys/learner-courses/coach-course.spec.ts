import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { stored } from '../../../helpers/learning';
import { expectBelow, expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

test.describe('a coach course', () => {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ]) {
    test(`Paper keeps the result and Close above the phone menu at ${viewport.width}px`, async ({
      page,
      request,
      signInAs,
    }) => {
      await page.setViewportSize(viewport);
      await pickTheme(request, await signInAs('it-admin'), 'paper');
      await signInAs('learner');
      const learner = new LearnerPage(page);
      await learner.openCourse(COURSE_IDS.feedback);
      await learner.button('Start coaching').click();
      const frame = page.locator('iframe[title="Giving feedback"]');
      await frame.contentFrame().getByRole('button', { name: 'End the session' }).click();
      const score = learner.main.getByText('Practice score: 80%');
      await expect(score).toBeVisible();
      const menu = page.getByRole('navigation', { name: 'Main' });
      const close = learner.button('Close');
      await expectBelow(score, menu);
      await expectBelow(close, menu);
      expect((await frame.boundingBox())!.height).toBeGreaterThanOrEqual(240);
      await expectNoHorizontalOverflow(page);
    });
  }

  test('opens in the page, and its result completes the course', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await learner.openCourse(COURSE_IDS.feedback);
    const coach = page.frameLocator('iframe[title="Giving feedback"]');

    await test.step('nothing starts until the learner says so', async () => {
      await expect(learner.button('Start coaching')).toBeVisible();
      expect((await stored(request, token, COURSE_IDS.feedback)).attempt).toBeNull();
      await expectNoA11yViolations(page);
    });
    await test.step('the coach is handed the learner’s context', async () => {
      await learner.button('Start coaching').click();
      await expect(coach.getByText('Ready with your context')).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });
    await test.step('the end completes the course, and the score follows', async () => {
      await coach.getByRole('button', { name: 'End the session' }).click();
      await expect(learner.main.getByText('Course completed')).toBeVisible();
      await expect(learner.main.getByText('Practice score: 80%')).toBeVisible();
      await expect(coach.getByText('The session is over')).toBeVisible();
      expect((await stored(request, token, COURSE_IDS.feedback)).completedAt).not.toBeNull();
    });
    await test.step('it is still completed after a reload, and can be opened again', async () => {
      await page.reload();
      await expect(learner.main.getByText('Course completed')).toBeVisible();
      await expect(learner.button('Talk again')).toBeVisible();
    });
  });

  test('is refused by the launch a page or a video uses, and nothing starts', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await learner.openCourse(COURSE_IDS.feedback);
    const launch = await page.request.post(
      `/learner-api/me/courses/${COURSE_IDS.feedback}/launch`,
      { headers: { origin: new URL(page.url()).origin } },
    );
    expect(launch.status()).toBe(409);
    expect((await stored(request, token, COURSE_IDS.feedback)).attempt).toBeNull();
  });
});
