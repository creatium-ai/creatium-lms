import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const PLACE = '/admin/settings/policies';
const POLICY = 'Code of conduct';
const WANTED = '/courses';
/** The web app believes for a minute that a person has nothing to accept. */
const A_MINUTE = 75_000;

const gate = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Please read and accept' });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function openUntilAsked(page: Page, path: string): Promise<void> {
  await expect(async () => {
    await page.goto(path);
    await expect(gate(page)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: A_MINUTE });
}

test('a policy is published, accepted once and read again later', async ({ page, signInAs }) => {
  test.setTimeout(4 * A_MINUTE);
  await signInAs('it-admin');

  await test.step('an admin writes and publishes it', async () => {
    await page.goto(PLACE);
    await expect(page.getByText('No policies yet')).toBeVisible();
    await expectSound(page);
    await press(page, 'Add a policy');
    await page.getByRole('textbox', { name: 'Title' }).fill(POLICY);
    await page.getByRole('textbox', { name: 'Text' }).fill('Be kind.\n<b>Always.</b>');
    await expectSound(page);
    await press(page, 'Publish');
    await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
    await expect(page).toHaveURL(/\/admin\/settings\/policies\/[0-9a-f-]{36}$/);
  });

  await test.step('the admin has to accept it too, and can', async () => {
    await openUntilAsked(page, PLACE);
    await press(page, 'Accept');
    await expect(page.getByText('1 of 4 accepted')).toBeVisible();
    await expect(page).toHaveURL(PLACE);
  });

  await test.step('a learner reads it first, with no menu, then has the page they asked for', async () => {
    await signInAs('learner');
    await openUntilAsked(page, WANTED);
    await expect(page.getByText('<b>Always.</b>')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Courses' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expectSound(page);
    await press(page, 'Accept');
    await expect(gate(page)).toHaveCount(0);
    await expect(page).toHaveURL(WANTED);
    await page.goto(WANTED);
    await expect(gate(page)).toHaveCount(0);
  });

  await test.step('it is in their settings', async () => {
    await page.goto('/settings');
    const mine = page.getByRole('region', { name: 'Policies' });
    await expect(mine.getByText(/^Accepted /)).toBeVisible();
    await mine.getByRole('button', { name: /^Read/ }).click();
    await expect(page.getByRole('dialog', { name: POLICY })).toContainText('Be kind.');
  });
});

test('whoever does not manage the company has no way to its policies', async ({
  page,
  signInAs,
}) => {
  await signInAs('manager');
  await page.goto(PLACE);
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});
