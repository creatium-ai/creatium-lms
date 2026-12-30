import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { stored } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSE_IDS } from '../../../mock-api/courses';
import { itemId, LESSON_SITE, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

/** The page behind everything: dark in the Room, light on Paper. */
const words = (page: Page) =>
  page
    .locator('[data-menu]')
    .first()
    .evaluate((shell) => getComputedStyle(shell).color);

const SCREENS = ['/learner', '/courses', '/analytics', '/settings'];

test('the theme an admin publishes is the one every learner screen has', async ({
  page,
  signInAs,
}) => {
  await signInAs('modules-learner');
  await page.goto('/learner');
  const onPaper = await words(page);

  await test.step('is picked with the keyboard, and saved with the page', async () => {
    await signInAs('it-admin');
    await page.goto('/admin/brand');
    const theme = page.getByRole('radiogroup', { name: 'Learner theme' });
    await expect(theme.getByRole('radio', { name: 'Paper' })).toBeChecked();
    await theme.getByRole('radio', { name: 'Paper' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(theme.getByRole('radio', { name: 'Room' })).toBeChecked();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. People see it')).toBeVisible();
    await page.reload();
    await expect(theme.getByRole('radio', { name: 'Room' })).toBeChecked();
  });

  await test.step('is what a learner sees, on every screen', async () => {
    await signInAs('modules-learner');
    for (const path of SCREENS) {
      await page.goto(path);
      expect(await words(page)).not.toBe(onPaper);
      await expectNoHorizontalOverflow(page);
      await expectNoA11yViolations(page);
    }
  });

  await test.step('the Room does not list what a course teaches', async () => {
    for (const course of [MODULE_COURSES.onboarding, MODULE_COURSES.single]) {
      await page.goto(`/courses/${course}`);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('After this course you can')).toBeHidden();
    }
  });

  await test.step('a lesson of the Room fills the screen, plays at once, and closes', async () => {
    const main = page.getByRole('main');
    const video = main.locator('video');
    await page.goto(`/courses/${MODULE_COURSES.onboarding}`);
    await main.getByRole('link', { name: 'Start Why price objections happen' }).click();
    await expect
      .poll(() => video.evaluate((one: HTMLVideoElement) => one.currentTime))
      .toBeGreaterThan(0);
    await expect(video).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    await main.getByRole('link', { name: 'Close and go back to Sales onboarding' }).click();
    await expect(main.getByRole('heading', { level: 1, name: 'Sales onboarding' })).toBeVisible();
  });
});

async function inView(control: Locator) {
  await expect(control).toBeInViewport({ ratio: 1 });
  const box = (await control.boundingBox())!;
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}

test.describe('a lesson in the Room', () => {
  test.beforeEach(async ({ request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), 'studio');
  });

  test('a press beside a coach leaves the session open and Close fits below it', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    await signInAs('learner');
    await learner.openCourse(COURSE_IDS.feedback);
    await learner.button('Start coaching').click();
    await expect(learner.lesson.getByText('Ready with your context')).toBeVisible();
    const frame = await inView(learner.frame);
    await page.mouse.click(frame.x / 2, frame.y + frame.height / 2);
    for (const width of [320, 360, 390, 412]) {
      await page.setViewportSize({ width, height: 640 });
      const close = await inView(learner.button('Close'));
      expect(close.y).toBeGreaterThanOrEqual((await inView(learner.frame)).bottom);
    }
    await learner.inLesson('End the session').press('Enter');
    await expect(learner.main.getByText('Practice score: 80%')).toBeVisible();
    await learner.backToCourses.click();
    await expect(page).toHaveURL(/\/courses$/);
  });

  test('chosen offline waits for the connection, and says so', async ({
    context,
    pageExpecting,
    signInAs,
  }) => {
    const page = await pageExpecting([/ERR_INTERNET_DISCONNECTED/, /request failed: /]);
    const learner = new LearnerModulesPage(page);
    const question = page.getByRole('alertdialog', { name: 'There is no connection' });
    await signInAs('modules-learner');
    await learner.openCourse(MODULE_COURSES.onboarding);
    await context.setOffline(true);
    await learner.main.getByRole('link', { name: /Why price objections happen/ }).click();
    await expect(question).toBeVisible();
    await expectNoA11yViolations(page);
    await context.setOffline(false);
    await question.getByRole('button', { name: 'Try again' }).click();
    await expect(learner.heading('Why price objections happen')).toBeVisible();
    await expect(question).toHaveCount(0);
  });

  for (const [place, start] of [
    [3, 'Start the roleplay'],
    [4, 'Start coaching'],
  ] as const) {
    test(`${start} keeps a failed save beside I have finished`, async ({
      pageExpecting,
      signInAs,
    }) => {
      const page = await pageExpecting([/503/]);
      const learner = new LearnerModulesPage(page);
      await signInAs('linked-learner');
      await page.route(`${LESSON_SITE}/**`, (route) =>
        route.fulfill({ contentType: 'text/html', body: 'Lesson' }),
      );
      await page.route('**/attempts/*/complete', (route) => route.fulfill({ status: 503 }), {
        times: 1,
      });
      await learner.open(`/courses/${MODULE_COURSES.linked}/items/${itemId('linked', place)}`);
      await learner.button(start).click();
      const finish = learner.button('I have finished');
      await finish.click();
      const warning = learner.main.locator('[data-tone="warning"]');
      await expect(warning).toHaveText('That did not save. Try again.');
      for (const [width, height] of [
        [1440, 900],
        [768, 1024],
        [390, 844],
        [844, 390],
      ]) {
        await page.setViewportSize({ width, height });
        const frame = await inView(learner.frame);
        const button = await inView(finish);
        const note = await inView(warning);
        expect(Math.min(button.y, note.y)).toBeGreaterThanOrEqual(frame.bottom);
        const gap = Math.max(
          button.x - note.right,
          note.x - button.right,
          button.y - note.bottom,
          note.y - button.bottom,
        );
        expect(gap).toBeGreaterThanOrEqual(0);
        expect(gap).toBeLessThanOrEqual(16);
      }
      await finish.click();
      await expect(finish).toBeHidden();
      await expect(warning).toBeHidden();
      await expect(learner.frame).toBeVisible();
    });
  }

  test('the Back arrow has a two-tone keyboard focus ring over a roleplay', async ({
    page,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    await signInAs('linked-learner');
    await page.route(`${LESSON_SITE}/**`, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<main><h1>Practice session</h1><p>Take a moment to plan your next call.</p></main>',
      }),
    );
    await learner.open(`/courses/${MODULE_COURSES.linked}/items/${itemId('linked', 3)}`);
    await learner.button('Start the roleplay').click();
    await expect(learner.lesson.getByRole('heading', { name: 'Practice session' })).toBeVisible();
    const back = learner.link('Back to Selling with questions');
    await expect(back).toHaveCSS('box-shadow', 'none');
    for (
      let step = 0;
      step < 8 && !(await back.evaluate((link) => link.matches(':focus')));
      step++
    ) {
      await page.keyboard.press('Shift+Tab');
    }
    await expect(back).toBeFocused();
    await expect(back).toHaveCSS('outline-color', 'rgb(255, 255, 255)');
    await expect(back).toHaveCSS('outline-style', 'solid');
    await expect(back).toHaveCSS('outline-width', '2px');
    await expect(back).toHaveCSS('box-shadow', 'rgb(26, 24, 23) 0px 0px 0px 7px');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/courses/${MODULE_COURSES.linked}$`));
  });

  test('a video starts for a press on its lesson, not for Back, Forward or a reload', async ({
    page,
    request,
    signInAs,
  }) => {
    const learner = new LearnerModulesPage(page);
    const token = await signInAs('modules-learner');
    const launches = async () =>
      (await stored(request, token, itemId('onboarding', 2))).calls.launch;
    const plays = () => expect.poll(() => learner.isPaused()).toBe(false);
    const waits = async (after: number) => {
      await expect(learner.button(/^(Play|Resume|Continue) /)).toBeVisible();
      await page.waitForTimeout(1000);
      await expect(learner.video).toHaveCount(0);
      expect(await launches()).toBe(after);
    };
    const lesson = learner.link(/Why price objections happen/);
    const close = learner.link('Close and go back to Sales onboarding');
    await learner.openCourse(MODULE_COURSES.onboarding);

    await test.step('opened with the keyboard', async () => {
      await lesson.focus();
      await page.keyboard.press('Enter');
      await plays();
      expect(await launches()).toBe(1);
    });
    await test.step('Back and Forward', async () => {
      await page.goBack();
      await expect(learner.heading('Sales onboarding')).toBeVisible();
      await page.goForward();
      await waits(1);
    });
    await test.step('Back to it after Close', async () => {
      await close.click();
      await expect(learner.heading('Sales onboarding')).toBeVisible();
      await page.goBack();
      await waits(1);
    });
    await test.step('a reload', async () => {
      await page.reload();
      await waits(1);
    });
    await test.step('its own button, and the lesson again after that', async () => {
      await learner.button(/^(Play|Resume|Continue) /).click();
      await plays();
      expect(await launches()).toBe(2);
      await expect(learner.main.getByText(/^Completed on /)).toBeVisible({ timeout: 15_000 });
      await close.click();
      await lesson.click();
      await plays();
      expect(await launches()).toBe(3);
    });
  });

  test('of two lessons pressed one right after the other, only the last one starts', async ({
    pageExpecting,
    request,
    signInAs,
  }) => {
    // The browser gives up the page of the first one.
    const page = await pageExpecting([
      new RegExp(`/courses/${COURSE_IDS.fire}\\S* \\(net::ERR_ABORTED\\)$`),
    ]);
    const learner = new LearnerPage(page);
    const token = await signInAs('learner');
    await page.route(`**/courses/${COURSE_IDS.fire}?*`, async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue().catch(() => undefined);
    });
    await learner.open();
    await learner.link(/Fire safety basics/).click();
    await learner.link(/Lifting safely/).click();
    await expect(learner.heading('Lifting safely')).toBeVisible();
    await expect.poll(() => learner.isPaused()).toBe(false);
    await page.waitForTimeout(2000);
    await expect(learner.heading('Lifting safely')).toBeVisible();
    // The mock counts the launches of all courses together.
    expect((await stored(request, token, COURSE_IDS.lifting)).calls.launch).toBe(1);
  });

  // 1280 × 720 at 200% zoom gives 640 × 360 CSS pixels.
  for (const [width, height] of [
    [320, 640],
    [667, 375],
    [640, 360],
  ]) {
    test(`the cross misses both package buttons at ${width} × ${height}`, async ({
      page,
      signInAs,
    }) => {
      const learner = new LearnerModulesPage(page);
      await page.setViewportSize({ width, height });
      await signInAs('modules-learner');
      await learner.open(`/courses/${MODULE_COURSES.onboarding}/items/${itemId('onboarding', 4)}`);
      await learner.start('Start the lesson');
      const cross = await inView(learner.link('Close and go back to Sales onboarding'));
      for (const name of ['Full screen', 'Close the lesson']) {
        const button = await inView(learner.button(name));
        expect(button.right <= cross.x || button.y >= cross.bottom, name).toBe(true);
      }
    });
  }
});
