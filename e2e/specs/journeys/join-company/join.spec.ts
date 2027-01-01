import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'uses a code and a company of the mock API');

const DOMAINS = 'Email domains';
const CODE = '015237';
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

const told = (page: Page) =>
  page.getByRole('region', { name: 'Joining by work email' }).getByRole('status');

async function askWith(page: Page, email: string): Promise<void> {
  await page.getByLabel('Work email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(heading(page, 'Check your email')).toBeFocused();
}

test('somebody with a work email joins from the sign-in page', async ({ page }) => {
  await page.goto('/lake-school');
  await page.getByRole('link', { name: 'Join with your work email' }).click();
  await expect(heading(page, 'Create your account')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);

  await askWith(page, 'mira.costa@lake-school.example');
  await expectNoA11yViolations(page);
  const code = page.getByLabel('Code', { exact: true });
  await code.fill('472601');
  await expect(page.getByRole('alert').getByText('This code is not right')).toBeVisible();
  await code.fill(CODE);

  // From here on it is the page of an invite.
  await page.waitForURL(/\/lake-school\/invite\//);
  await expect(heading(page, 'Join Lake School')).toBeVisible();
});

test('the longer code after several wrong tries works too', async ({ page }) => {
  await page.goto('/lake-school/join');
  await askWith(page, 'mira.costa@lake-school.example');
  await page.getByLabel('Code', { exact: true }).fill('km7pq2rst4');
  await page.waitForURL(/\/lake-school\/invite\//);
});

test('somebody who needs a yes first is told so', async ({ page }) => {
  await page.goto('/lake-school/join');
  await askWith(page, 'waits@lake-school.example');
  await page.getByLabel('Code', { exact: true }).fill(CODE);
  await expect(heading(page, 'Almost there')).toBeFocused();
  await expect(page.getByText('An admin has to approve you first.')).toBeVisible();
  await expectNoA11yViolations(page);
});

test('a company that did not turn it on has no such page', async ({ page }) => {
  await page.goto('/east-school/join');
  await expect(page).toHaveURL(/\/east-school$/);
  await expect(page.getByRole('link', { name: 'Join with your work email' })).toHaveCount(0);
});

test('an admin turns it on and answers who waits', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/admin/settings/sign-in');
  await page.getByRole('button', { name: /^Joining by work email/ }).click();

  await test.step('a public mail service is refused', async () => {
    await page.getByRole('switch', { name: 'People can join by themselves' }).click();
    await page.getByLabel(DOMAINS).fill('gmail.com');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(/Public ones like gmail.com do not work/)).toBeVisible();
  });

  await test.step('its own domain is saved', async () => {
    const approval = page.getByRole('switch', { name: 'An admin approves each person' });
    await expect(approval).toBeDisabled();
    await page.getByLabel(DOMAINS).fill('example.org');
    await expect(approval).toBeEnabled();
    await page.getByLabel(DOMAINS).fill('@lake-school.example');
    await expect(approval).toBeDisabled();
    await expect(approval).toBeChecked();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(told(page)).toHaveText('Saved.');
    await expect(page.getByLabel(DOMAINS)).toHaveValue('lake-school.example');
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
  });

  await test.step('People says that somebody waits, and leads there', async () => {
    await page.goto('/admin/people');
    await expect(page.getByText('2 people want to join.')).toBeVisible();
    await page.getByRole('link', { name: 'Review' }).click();
    // Somebody waits, so the row is open already.
    await expect(page.getByRole('heading', { name: 'Waiting for you' })).toBeVisible();
  });

  await test.step('one is approved and one declined', async () => {
    await page.getByRole('button', { name: 'Approve ivo.lund@lake-school.example' }).click();
    await expect(told(page)).toHaveText('Approved. They get an email.');
    await page.getByRole('button', { name: 'Decline nia.cole@lake-school.example' }).click();
    await expect(told(page)).toHaveText('Declined.');
    await expect(page.getByRole('heading', { name: 'Waiting for you' })).toHaveCount(0);
  });
});
