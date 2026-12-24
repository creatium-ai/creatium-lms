import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { ADMIN_SIGN_IN, HOME_HEADING } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

test('the bare address opens the admin sign-in for someone signed out', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: ADMIN_SIGN_IN })).toBeVisible();
});

test('the bare address opens the admin area for an admin', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: HOME_HEADING })).toBeVisible();
});

test("the bare address opens a learner's own home, not a refusal", async ({ page, signInAs }) => {
  await signInAs('learner');
  await page.goto('/');
  await expect(page).toHaveURL(/\/learner$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
});
