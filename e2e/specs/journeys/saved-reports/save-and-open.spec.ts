import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const PLACE = '/admin/analytics/reports';
const NAME = 'Who is overdue';
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('a report is saved, opened again, taken as a file and deleted', async ({ page, signInAs }) => {
  await signInAs('manager');

  await test.step('it is made from Analytics', async () => {
    await page.goto('/admin/analytics');
    await page.getByRole('link', { name: 'Saved reports' }).click();
    await expect(page.getByText('No saved reports yet')).toBeVisible();
    await expectSound(page);
    await press(page, 'New report');
    await page.getByRole('textbox', { name: 'Name' }).fill(NAME);
    await expectSound(page);
    await press(page, 'Save');
    await expect(page).toHaveURL(new RegExp(`${PLACE}/[0-9a-f-]{36}$`));
  });

  await test.step('it opens from the list with the people in it', async () => {
    await page.goto(PLACE);
    await page.getByRole('link', { name: NAME }).click();
    await expect(page.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
    // A table, or a list on a phone.
    await expect(page.getByText('Fire safety').filter({ visible: true })).toBeVisible();
    await expectSound(page);
  });

  await test.step('the file has the same people', async () => {
    const saved = page.waitForEvent('download');
    await press(page, 'Export CSV');
    const text = await readFile(await (await saved).path(), 'utf8');
    expect(text).toContain('Asha Example');
  });

  await test.step('it comes by email every Monday, until that is stopped', async () => {
    const choice = page.getByRole('combobox', { name: 'Email it to me' });
    await choice.click();
    await page.getByRole('option', { name: 'Every Monday' }).click();
    await expect(page.getByText('Saved. You get it by email from the next one on.')).toHaveCount(2);
    await page.reload();
    await expect(choice).toContainText('Every Monday');
    await expectSound(page);
  });

  await test.step('it is deleted after one question', async () => {
    await press(page, 'Delete');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('No saved reports yet')).toBeVisible();
  });
});

test('whoever reads no progress has no way to the reports', async ({ page, signInAs }) => {
  await signInAs('author');
  await page.goto(PLACE);
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});
