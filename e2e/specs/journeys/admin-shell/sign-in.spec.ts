import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { ADMIN_SIGN_IN, AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'reads the ways to sign in from the mock sign-in server');

const KEYCLOAK = /\/protocol\/openid-connect\/auth(\?|$)/;
const EMAIL = 'asha@example.com';

/** Every address the browser asks for. Servers write these to their logs. */
function addressesOf(page: Page): string[] {
  const addresses: string[] = [];
  page.on('request', (request) => addresses.push(decodeURIComponent(request.url())));
  return addresses;
}

test('the admin sign-in goes on with the email, and never in an address', async ({ page }) => {
  const addresses = addressesOf(page);
  const shell = new AdminShellPage(page);
  await shell.open('/admin/people?team=x');
  await expect(shell.heading(ADMIN_SIGN_IN)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Google' })).toBeVisible();
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  const email = page.getByRole('textbox', { name: 'Work email' });
  await email.fill(EMAIL);
  const handedOver = page.waitForRequest((request) => KEYCLOAK.test(request.url()));
  await email.press('Enter');
  const sent = new URLSearchParams((await handedOver).postData() ?? '');
  expect(sent.get('login_hint')).toBe(EMAIL);
  await expect(page).toHaveURL(KEYCLOAK);
  expect(addresses.filter((address) => address.includes(EMAIL))).toEqual([]);
});

test('the company sign-in needs no email, and leaves out one that was typed', async ({ page }) => {
  const addresses = addressesOf(page);
  await page.goto('/admin');
  await page.getByRole('textbox', { name: 'Work email' }).fill(EMAIL);
  await page.getByRole('button', { name: 'SSO' }).click();
  await expect(page).toHaveURL(KEYCLOAK);
  expect(new URL(page.url()).searchParams.get('kc_idp_hint')).toBe('work-sso');
  expect(addresses.filter((address) => address.includes(EMAIL))).toEqual([]);
});

test('sign-up leads the first admin through sign-in, and back to sign-in', async ({ page }) => {
  const shell = new AdminShellPage(page);
  await shell.open('/admin');
  await page.getByRole('link', { name: /^(Sign up|Start setup)$/ }).click();
  await expect(page).toHaveURL('/admin/sign-up');
  await expect(shell.heading('Run interactive learning that sticks')).toBeVisible();
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/admin');
  await page.getByRole('link', { name: /^(Sign up|Start setup)$/ }).click();
  await page.getByRole('button', { name: 'Start setup' }).click();
  await expect(page).toHaveURL(KEYCLOAK);
});

test('the moving background respects motion preferences and keeps the form in place', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/admin');
  const photos = page.locator('main figure img[alt=""]');
  const email = page.getByRole('textbox', { name: /^(Work email|Email)$/ });
  await email.fill(EMAIL);
  await expect(photos).toHaveCount(5);
  await expect(photos.first()).toHaveCSS('animation-duration', '35s');
  await expect(page.getByRole('button', { name: /background/i })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  const initial = await email.boundingBox();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(photos).toHaveCount(1);
  await expect(photos.first()).toHaveCSS('animation-name', 'none');
  expect(await email.boundingBox()).toEqual(initial);
  await expect(email).toHaveValue(EMAIL);
  await expectNoHorizontalOverflow(page);
});
