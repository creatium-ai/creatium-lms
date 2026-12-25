import { expect, test, type Page } from '@playwright/test';
import {
  account,
  accountOf,
  authenticatorCode,
  company,
  expectSignedIn,
  googleSays,
  isSignedIn,
  member,
  newcomer,
  thereAndBack,
} from './world';

// Runs on the same install, started again with two-step sign-in turned on.
async function someone(page: Page, given: Parameters<typeof account>[1]): Promise<string> {
  const { email, sub, hd } = newcomer();
  const id = await account(email, { password: true, ...given });
  member(company('Safe Works'), email, { status: 'active', account: id });
  await googleSays({ email, sub, hd });
  await thereAndBack(page);
  expect(await isSignedIn(page)).toBe(false);
  await expect(page).toHaveURL(/localhost:8080/);
  return id;
}

for (const [who, admin] of [
  ['a learner', false],
  ['an admin', true],
] as const) {
  test(`${who} with an authenticator is asked for its code after Google`, async ({ page }) => {
    const id = await someone(page, { twoStep: true, admin });
    await page.locator('input[name=otp]').fill(authenticatorCode());
    await page.locator('input[name=otp]').press('Enter');
    await expectSignedIn(page);
    expect(await accountOf(page)).toBe(id);
  });
}

test('an admin who has none yet cannot set one up through Google alone', async ({ page }) => {
  await someone(page, { admin: true });
  await expect(page.locator('input[name=totp], input[name=otp]')).toHaveCount(0);
  await expect(page.locator('input[name=code], input[name=password]').first()).toBeVisible();
});
