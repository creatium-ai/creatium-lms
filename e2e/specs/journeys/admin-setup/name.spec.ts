import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';

test.skip(noMockApi, 'signs in through the mock API');

// The page ignores a second press within 0.4 seconds, as a double tap.
const READ_MS = 500;
const NO_ANSWER = [/ERR_INTERNET_DISCONNECTED/, /request failed: /];

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const name = (page: Page) => page.getByLabel('Company name');

async function press(page: Page, button: string): Promise<void> {
  await page.waitForTimeout(READ_MS);
  await page.getByRole('button', { name: button, exact: true }).click();
}

async function goOn(page: Page, button: string, next: string): Promise<void> {
  await press(page, button);
  await expect(heading(page)).toHaveText(next);
}

async function expectSavedName(page: Page, saved: string): Promise<void> {
  await page.goto('/admin/settings/general');
  await expect(name(page)).toHaveValue(saved);
}

test('a name that could not be saved stays after Skip, and is saved on the last page', async ({
  pageExpecting,
  signInAs,
}) => {
  test.slow();
  const page = await pageExpecting(NO_ANSWER);
  await signInAs('new-admin');
  await page.goto('/admin/setup');
  await name(page).fill('North School');
  await page.context().setOffline(true);
  await press(page, 'Continue');
  const kept = page.getByText('If you skip, your company name stays in this tab');
  await expect(kept).toBeVisible();
  await page.context().setOffline(false);
  await atEverySize(page, () => expect(kept).toBeVisible());

  await goOn(page, 'Skip', 'Start with a course');
  await goOn(page, 'Skip', 'Invite your team');
  await goOn(page, 'Skip', 'Your LMS is ready');
  const notYet = page.getByText('Your company name is not saved yet.');
  await atEverySize(page, () => expect(notYet).toBeVisible());
  await page.getByRole('button', { name: 'Save again' }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await expect(heading(page)).toBeFocused();
  await expectSavedName(page, 'North School');
});

test('a name saved in one tab is not lost to another tab without a word', async ({
  page,
  context,
  signInAs,
}) => {
  test.slow();
  await signInAs('new-admin');
  await page.goto('/admin/setup');
  const other = await context.newPage();
  await other.goto('/admin/setup');

  await name(page).fill('North School');
  await goOn(page, 'Continue', 'Start with a course');
  await name(other).fill('West School');
  await press(other, 'Continue');
  const told = other.getByText('Someone else changed the name. Reload this page and try again.');
  await expect(told).toBeVisible();
  await atEverySize(other, () => expect(told).toBeVisible());
  await expectSavedName(page, 'North School');

  // What was typed is still there, and now it is a choice to save it.
  await other.reload();
  await expect(name(other)).toHaveValue('West School');
  await goOn(other, 'Continue', 'Start with a course');
  await expectSavedName(page, 'West School');
});

test('a kept name is not saved over the name of another tab without a word', async ({
  pageExpecting,
  context,
  signInAs,
}) => {
  test.slow();
  const page = await pageExpecting(NO_ANSWER);
  await signInAs('new-admin');
  await page.goto('/admin/setup');
  await name(page).fill('North School');
  await page.context().setOffline(true);
  await press(page, 'Continue');
  await expect(page.getByText('If you skip, your company name stays in this tab')).toBeVisible();
  await page.context().setOffline(false);
  await goOn(page, 'Skip', 'Start with a course');

  const other = await context.newPage();
  await other.goto('/admin/setup');
  await name(other).fill('West School');
  await goOn(other, 'Continue', 'Start with a course');

  await goOn(page, 'Skip', 'Invite your team');
  await goOn(page, 'Skip', 'Your LMS is ready');
  await page.getByRole('button', { name: 'Save again' }).click();
  const told = page.getByText('Someone else changed the name. Reload this page and try again.');
  await atEverySize(page, () => expect(told).toBeVisible());
  await expectSavedName(other, 'West School');

  // Now it is a choice to save it.
  await page.reload();
  await page.getByRole('button', { name: 'Save again' }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  await expectSavedName(other, 'North School');
});

test('the same tab can change its own name again', async ({ page, signInAs }) => {
  await signInAs('new-admin');
  await page.goto('/admin/setup');
  for (const typed of ['North School', 'West School', 'East School']) {
    await name(page).fill(typed);
    await goOn(page, 'Continue', 'Start with a course');
    await goOn(page, 'Back', 'Make it yours');
  }
  await expectSavedName(page, 'East School');
});
