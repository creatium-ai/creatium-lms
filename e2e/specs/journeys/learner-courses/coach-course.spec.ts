import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { stored } from '../../../helpers/learning';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { COURSE_IDS } from '../../../mock-api/courses';
import { LearnerPage } from '../../../pages/learner-page';

test.describe('a coach course', () => {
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

  test('keeps no score a learner sends', async ({ page, signInAs }) => {
    const learner = new LearnerPage(page);
    await signInAs('learner');
    await learner.openCourse(COURSE_IDS.feedback);
    const launched = page.waitForResponse((answer) => answer.url().endsWith('/context-launch'));
    await learner.button('Start coaching').click();
    const { launchId } = (await (await launched).json()) as { launchId: string };
    const sent = await page.request.post(`/learner-api/me/launches/${launchId}/result`, {
      headers: { origin: new URL(page.url()).origin },
      data: { score: 1 },
    });
    expect(sent.status()).toBe(200);
    expect(await sent.json()).toMatchObject({ score: null });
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
