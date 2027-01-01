import { LEARNER_THEMES } from '@open-lms/contracts';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const PLACE = '/admin/calendar';
const EVENT = 'Town hall';
const MOVED = 'All hands';
const YEAR = new Date().getUTCFullYear() + 1;

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const dialog = (page: Page) => page.getByRole('dialog');
const field = (page: Page, name: string) => dialog(page).getByLabel(name, { exact: true });

/** Opened the way a person does it. */
async function openCalendar(page: Page): Promise<void> {
  await page.goto('/learner');
  await page.getByRole('banner').locator('summary').click();
  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
}

test('an event is added, seen by a learner, changed and deleted', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');

  await test.step('an admin adds one for a whole day', async () => {
    await page.goto(PLACE);
    await expect(page.getByText('No events yet')).toBeVisible();
    await expectSound(page);
    await press(page, 'Add an event');
    await dialog(page).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(field(page, 'Title')).toBeFocused();
    await field(page, 'Title').fill(EVENT);
    await dialog(page).getByRole('switch', { name: 'Whole day' }).click();
    await field(page, 'First day').fill(`${YEAR}-03-04`);
    await field(page, 'Place').fill('Hall A');
    await expectSound(page);
    await dialog(page).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Calendar' })).toContainText('Hall A');
  });

  await test.step('a learner has it under its month', async () => {
    await signInAs('learner');
    await openCalendar(page);
    const month = page.getByRole('region', { name: `March ${YEAR}` });
    await expect(month.getByRole('heading', { name: EVENT })).toBeVisible();
    await expect(month).toContainText('All day, Hall A');
    await expectSound(page);
  });

  await test.step('a changed one moves', async () => {
    await signInAs('it-admin');
    await page.goto(PLACE);
    await press(page, `Change ${EVENT}`);
    await field(page, 'Title').fill(MOVED);
    await field(page, 'First day').fill(`${YEAR}-04-05`);
    await field(page, 'Last day').fill(`${YEAR}-04-05`);
    await press(page, 'Save');
    await expect(page.getByText(MOVED)).toBeVisible();
    await signInAs('learner');
    await openCalendar(page);
    const month = page.getByRole('region', { name: `April ${YEAR}` });
    await expect(month.getByRole('heading', { name: MOVED })).toBeVisible();
    await expect(page.getByText(EVENT)).toHaveCount(0);
  });

  await test.step('a deleted one goes away', async () => {
    await signInAs('it-admin');
    await page.goto(PLACE);
    await press(page, `Delete ${MOVED}`);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('No events yet')).toBeVisible();
  });
});

for (const look of LEARNER_THEMES) {
  test(`the calendar is there and reads well in ${look}`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), look);
    await signInAs('learner');
    await openCalendar(page);
    await expectSound(page);
  });
}

test('whoever does not manage courses cannot plan events', async ({ page, signInAs }) => {
  await signInAs('manager');
  await page.goto(PLACE);
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});
