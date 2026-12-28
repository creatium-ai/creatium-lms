import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { GOOGLE_URL } from '../../../helpers/ports';

test.skip(noMockApi, 'chooses a person at the invented Google of the mock API');
test.use({ baseURL: GOOGLE_URL });

const button = (page: Page) => page.getByRole('button', { name: 'Continue with Google' });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const SIGN_IN = /\/realms\/no-google\/protocol\/openid-connect\/auth/;

/** Presses the button and chooses somebody at the invented Google. */
async function choose(page: Page, who: string): Promise<void> {
  await button(page).click();
  await expect(heading(page, 'Invented Google')).toBeVisible();
  await page.getByRole('link', { name: who, exact: true }).click();
}

/** Types the name, and waits until its address is looked up: leaving earlier would cut that off. */
async function nameCompany(page: Page, name: string): Promise<void> {
  const lookedUp = page.waitForResponse(
    (answer) =>
      answer.request().method() === 'POST' && new URL(answer.url()).pathname === '/sign-up',
  );
  await page.getByLabel('Company name').fill(name);
  await (await lookedUp).finished();
}

const passSent = (page: Page) => page.waitForRequest((asked) => SIGN_IN.test(asked.url()));

test('signs in somebody with an account, without another question', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(button(page)).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  const sent = passSent(page);
  await choose(page, 'known');
  const asked = await sent;
  // The email and the pass are in the body, never in an address.
  expect(asked.method()).toBe('POST');
  expect(asked.url()).toMatch(/\/auth$/);
  const body = new URLSearchParams(asked.postData() ?? '');
  expect(body.get('login_hint')).toBe('lea@example.org');
  expect(body.has('lms_sign_in_pass')).toBe(true);
});

test('somebody new names their company and is in', async ({ page }) => {
  await page.goto('/sign-up');
  await nameCompany(page, 'Oak Hill');
  await choose(page, 'new');
  await expect(heading(page, 'Name your company')).toBeVisible();
  await expect(page.getByText('noa@example.org')).toBeVisible();
  await expect(page.getByLabel('Company name')).toHaveValue('Oak Hill');
  await expect(page.getByLabel('Work email')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  const sent = passSent(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const body = new URLSearchParams((await sent).postData() ?? '');
  expect(body.get('login_hint')).toBe('noa@example.org');
});

test('Enter in the sign-up form still asks for the emailed code', async ({ page }) => {
  await page.goto('/sign-up');
  await expect(button(page)).toBeVisible();
  await page.getByLabel('Company name').fill('Oak Hill');
  await page.getByLabel('Work email').fill('lea@example.org');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Check your email')).toBeVisible();
});

test('comes back to the same page when they cancel', async ({ page }) => {
  await page.goto('/east-school');
  await choose(page, 'Cancel');
  await expect(page).toHaveURL(`${GOOGLE_URL}/east-school`);
  await expect(button(page)).toBeVisible();
});

for (const [who, title] of [
  ['stranger', 'No account yet'],
  ['company', 'Google does not work here'],
  ['elsewhere', 'Use your email instead'],
] as const) {
  test(`says what is wrong: ${title}`, async ({ page }) => {
    await page.goto('/sign-in');
    await choose(page, who);
    await expect(heading(page, title)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    await page.getByRole('link', { name: 'Go back' }).click();
    await expect(button(page)).toBeVisible();
  });
}
