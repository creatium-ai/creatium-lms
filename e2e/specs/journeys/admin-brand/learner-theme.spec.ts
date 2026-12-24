import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';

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
});
