import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { MODULE_COURSES } from '../../../mock-api/module-courses';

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
