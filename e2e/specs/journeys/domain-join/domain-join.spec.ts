import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'uses the code and the companies of the mock API');

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

async function expectGoodPage(page: Page): Promise<void> {
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
}

async function toCode(page: Page, email: string): Promise<void> {
  await page.getByLabel('Work email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(heading(page, 'Check your email')).toBeFocused();
}

test('an employee joins from the sign-in page of their company', async ({ page }) => {
  await page.goto('/hill-school');
  await page.getByRole('link', { name: 'Join with a work email' }).click();
  await expect(heading(page, 'Join with a work email')).toBeVisible();
  await expectGoodPage(page);
  await toCode(page, 'sam@example.com');
  await expectGoodPage(page);
  const signIn = page.waitForRequest(
    (request) => new URL(request.url()).pathname === '/auth/sign-in',
  );
  await page.getByLabel('Code', { exact: true }).fill('01523 70481');
  await page.getByRole('button', { name: 'Join' }).click();
  expect(new URLSearchParams((await signIn).postData() ?? '').get('email')).toBe('sam@example.com');
});

test('somebody who cannot join this way is told what to do', async ({ page }) => {
  const next = { invited: 'Use your invite', member: 'Sign in', left: 'You can’t join here' };
  for (const [name, title] of Object.entries(next)) {
    await page.goto('/hill-school/join');
    await toCode(page, name + '@example.com');
    await page.getByLabel('Code', { exact: true }).fill('0152370481');
    await page.getByRole('button', { name: 'Join' }).click();
    await expect(heading(page, title)).toBeFocused();
    await expectGoodPage(page);
  }
});

test('an admin turns it on once the domain is proven', async ({ page, signInAs }) => {
  await signInAs('admin');
  await page.goto('/admin/settings/sign-in');
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
  const card = page.getByRole('button', { name: /^Join with a work email/ });
  await card.press('Enter');
  const domains = page.getByLabel('Work email domains');
  await domains.fill('new.example.com');
  await page.getByRole('switch', { name: 'Let people join' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/Check the DNS TXT record/)).toBeVisible();
  await expectGoodPage(page);
  await domains.fill('example.com');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await expect(card).toHaveAccessibleName('Join with a work email On');
  await expectGoodPage(page);
});
