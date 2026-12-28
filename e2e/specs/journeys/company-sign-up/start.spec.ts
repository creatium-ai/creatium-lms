import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'uses a code and a taken address from the mock API');

const EMAIL = 'lea@example.org';
const CODE = '015237';
const TYPED = ['Forest', 'Mill', '72'].join(' ');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

/** Tabs until the control has the focus, as someone without a mouse does. */
async function tabTo(page: Page, name: string): Promise<void> {
  const target = page
    .getByLabel(name, { exact: true })
    .or(page.getByRole('button', { name, exact: true }))
    .first();
  for (let presses = 0; presses < 12; presses += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
  }
  await expect(target).toBeFocused();
}

const signInRequest = (page: Page) =>
  page.waitForRequest((request) => new URL(request.url()).pathname === '/auth/sign-in');

test('start free, paste the code, make a password and go on to sign-in', async ({ page }) => {
  const early: string[] = [];
  page.on('request', (request) => {
    if (request.postData()?.includes(TYPED)) {
      early.push(new URL(request.url()).pathname);
    }
  });
  await page.goto('/sign-up');
  await page.getByLabel('Company name').fill('River Mill');
  await expect(page.getByText(/\/river-mill-2$/).first()).toBeAttached();
  await page.getByLabel('Work email').fill(EMAIL);
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(heading(page, 'Check your email')).toBeFocused();
  await expectNoA11yViolations(page);
  // Back, and the address itself, both lead to the first screen with everything still typed in.
  await page.goBack();
  await expect(heading(page, 'Sign up')).toBeFocused();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: `Use another email, ${EMAIL}` }).click();
  await expect(page.getByLabel('Work email')).toHaveValue(EMAIL);
  await page.getByRole('button', { name: 'Continue' }).click();
  const code = page.getByLabel('Code', { exact: true });
  await code.fill('472601');
  await expect(page.getByRole('alert').getByText('This code is not right')).toBeVisible();
  await expect(code).toBeFocused();
  await page.getByRole('button', { name: 'Send a new code' }).click();
  await expect(page.getByText('A new code is on its way.')).toBeVisible();
  // The sixth digit sends it.
  await code.fill(CODE);

  await expect(heading(page, 'Create a password')).toBeFocused();
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await page.getByLabel('New password').fill('short');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByLabel('New password')).toBeFocused();
  expect(early).toEqual([]);
  await page.getByLabel('New password').fill(TYPED);
  const signIn = signInRequest(page);
  await page.getByRole('button', { name: 'Save password' }).click();
  const sent = await signIn;
  expect(sent.method()).toBe('POST');
  expect(Object.fromEntries(new URLSearchParams(sent.postData() ?? ''))).toEqual({
    email: EMAIL,
    returnTo: '/admin',
  });
  await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth(\?|$)/);
});

test('a reload stays on the code and on the password', async ({ page }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Company name').fill('Oak Hill');
  await page.getByLabel('Work email').fill(EMAIL);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(heading(page, 'Check your email')).toBeVisible();
  await page.reload();
  await expect(heading(page, 'Check your email')).toBeVisible();
  await expect(page.getByRole('button', { name: `Use another email, ${EMAIL}` })).toBeVisible();
  await page.getByLabel('Code', { exact: true }).fill(CODE);
  await expect(heading(page, 'Create a password')).toBeVisible();
  await page.reload();
  await expect(heading(page, 'Create a password')).toBeVisible();
  // One Back leads to the first screen, as it does without a reload.
  await page.goBack();
  await expect(heading(page, 'Sign up')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code', { exact: true }).fill(CODE);
  await expect(heading(page, 'Create a password')).toBeVisible();
  await page.reload();
  const signIn = signInRequest(page);
  await page.getByRole('button', { name: 'Skip for now' }).click();
  expect((await signIn).method()).toBe('POST');
});

test('sign-up works with the keyboard alone, and without a password', async ({ page }) => {
  await page.goto('/sign-up');
  await page.keyboard.press('Enter');
  await tabTo(page, 'Company name');
  await page.keyboard.type('Oak Hill');
  await tabTo(page, 'Work email');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Work email')).toBeFocused();
  await expect(page.getByRole('alert').getByText('Enter your work email')).toBeVisible();
  await page.keyboard.type(EMAIL);
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Check your email')).toBeFocused();
  await tabTo(page, 'Code');
  await page.keyboard.type(CODE);
  await expect(heading(page, 'Create a password')).toBeFocused();
  await expect(page.getByText(/authenticator|two-step/i)).toHaveCount(0);
  await tabTo(page, 'Skip for now');
  const signIn = signInRequest(page);
  await page.keyboard.press('Enter');
  expect((await signIn).method()).toBe('POST');
});

test('someone with an account gets the same screens, and their code signs them in', async ({
  page,
}) => {
  const email = 'has-account@example.org';
  await page.goto('/sign-up');
  await page.getByLabel('Company name').fill('Birch Bay');
  await page.getByLabel('Work email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('We sent a code to')).toBeVisible();
  const signIn = signInRequest(page);
  await page.getByLabel('Code', { exact: true }).fill(CODE);
  const sent = await signIn;
  expect(sent.method()).toBe('POST');
  expect(Object.fromEntries(new URLSearchParams(sent.postData() ?? ''))).toEqual({
    email,
    returnTo: '/sign-up/open',
  });
  await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth(\?|$)/);
});

test('the old address still leads here', async ({ page }) => {
  await page.goto('/start');
  await expect(page).toHaveURL('/sign-up');
  await expect(heading(page, 'Sign up')).toBeVisible();
});

test('nothing is cut off with the page twice as large', async ({ page }) => {
  // What a browser does at 200%: half the room, in both directions.
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/sign-up');
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Continue' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeInViewport();
});
