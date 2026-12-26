import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { HOME_HEADING } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

// The page ignores a second press within 0.4 seconds, as a double tap.
const READ_MS = 500;
const LIST = '/account/lms';
const STEPS = ['Company', 'Brand', 'Content', 'People'];
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const steps = (page: Page) => page.getByRole('list', { name: 'Setup steps' }).getByRole('listitem');

async function press(page: Page, name: string, next: string): Promise<void> {
  await page.waitForTimeout(READ_MS);
  await page.getByRole('button', { name, exact: true }).click();
  await expect(heading(page)).toHaveText(next);
}

/**
 * Everything on the page is loaded, and setup has noted in a cookie that it was opened. Leaving
 * earlier cuts off what still loads, and the admin area would open setup by itself again.
 */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  const noted = async () =>
    (await page.context().cookies()).some(({ name }) => name.startsWith('lms_setup_opened_'));
  await expect.poll(noted).toBe(true);
}

/** The address follows the name until someone types one. */
async function name(page: Page, company: string, address: string): Promise<void> {
  await page.getByLabel('Company name').fill(company);
  await expect(page.getByLabel('Address')).toHaveValue(address);
}

test('New LMS is the usual setup with the company first, and is made once', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto(LIST);
  await page.getByRole('link', { name: 'New LMS' }).click();
  await expect(heading(page)).toHaveText('Name your company');
  await expect(steps(page)).toContainText(STEPS);
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
  await name(page, 'Pine Valley Clinic', 'pine-valley-clinic');
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalOverflow(page);
  }
  await expectNoA11yViolations(page);

  await press(page, 'Continue', 'Make it yours');
  await expect(steps(page)).toContainText(STEPS);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('radio', { name: 'Black' }).check();
  await press(page, 'Continue', 'Start with a course');
  await expectNoHorizontalOverflow(page);
  await press(page, 'Back', 'Make it yours');
  await press(page, 'Back', 'Name your company');
  // On the smallest phone the name of the step stays on one line beside Skip.
  expect((await steps(page).first().boundingBox())?.height).toBeLessThan(40);
  await expect(page.getByLabel('Address')).toHaveValue('pine-valley-clinic');
  await expect(page.getByLabel('Address')).not.toBeEditable();
  await page.getByLabel('Company name').fill('Pine Valley Health');
  await press(page, 'Continue', 'Make it yours');
  await expect(page.getByRole('radio', { name: 'Black' })).toBeChecked();
  await press(page, 'Continue', 'Start with a course');
  await press(page, 'Continue', 'Invite your team');
  await press(page, 'Skip', 'Your LMS is ready');

  await settle(page);
  await page.goto(LIST);
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Pine Valley' })).toHaveCount(1);
  // The LMS they came from is as it was.
  await page.getByRole('link', { name: /Example School/ }).click();
  await expect(page.getByRole('heading', { name: HOME_HEADING })).toBeVisible();
  await page.goto('/admin/setup');
  await expect(page.getByRole('radio', { name: 'Teal' })).toBeChecked();
});

test("the browser's own Back leads to the list, not to a second LMS", async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto(LIST);
  await page.getByRole('link', { name: 'New LMS' }).click();
  await name(page, 'Quill Studio', 'quill-studio');
  await press(page, 'Continue', 'Make it yours');
  await settle(page);
  await page.goBack();
  await expect(page).toHaveURL(LIST);
});

test('a second tab with another LMS never turns up in the setup of the new one', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto('/account/lms/new');
  await name(page, 'Elm Bakery', 'elm-bakery');
  await press(page, 'Continue', 'Make it yours');
  const second = await page.context().newPage();
  await second.goto(LIST);
  await second.getByRole('link', { name: /Example School/ }).click();
  await expect(second.getByRole('heading', { name: HOME_HEADING })).toBeVisible();
  await settle(page);
  await page.reload();
  await expect(heading(page)).toHaveText('Make it yours');
  await press(page, 'Back', 'Name your company');
  await expect(page.getByLabel('Address')).toHaveValue('elm-bakery');
});

test('a taken address is said beside it, and nothing is made', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await page.goto('/account/lms/new');
  await name(page, 'River Mill', 'river-mill-2');
  await page.getByLabel('Address').fill('river-mill');
  await press(page, 'Continue', 'Name your company');
  await expect(page.getByText('This address is taken. Try river-mill-2.')).toBeVisible();
  await expect(page.getByLabel('Company name')).toHaveValue('River Mill');
  await press(page, 'Back', 'My LMSs');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
});

test('setup left half way goes on when an admin opens that LMS again', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto('/account/lms/new');
  await name(page, 'Oak Bakery', 'oak-bakery');
  await press(page, 'Continue', 'Make it yours');
  await settle(page);
  await page.goto(LIST);
  await page.getByRole('link', { name: /Oak Bakery/ }).click();
  await page.getByRole('link', { name: 'Open setup' }).click();
  await expect(heading(page)).toHaveText('Make it yours');
});
