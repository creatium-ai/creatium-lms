import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';

const PATH = '/admin/settings/creatium';
// Made up. The mock API refuses a key that ends in 0000 when it is checked.
const BAD_KEY = 'sk_live_made-up-0000';
const KEY = 'sk_live_made-up-0001';
const SAVED = 'Saved, ends in 0001';

const main = (page: Page): Locator => page.getByRole('main');
const button = (page: Page, name: string): Locator => main(page).getByRole('button', { name });
const keyField = (page: Page): Locator => main(page).getByLabel('API key', { exact: true });

async function open(page: Page): Promise<void> {
  await page.goto(PATH);
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
}

test('an IT admin connects Creatium, checks the key and removes it', async ({ page, signInAs }) => {
  test.slow();
  await signInAs('it-admin');
  await open(page);

  await test.step('a wrong key is found before it is saved', async () => {
    await expect(main(page).getByRole('heading', { level: 1, name: 'Creatium' })).toBeVisible();
    await keyField(page).fill('sk-of-another-service');
    await button(page, 'Save').click();
    await expect(main(page).getByText(/Paste the whole Creatium key/)).toBeVisible();
    await keyField(page).fill(BAD_KEY);
    await button(page, 'Check key').click();
    await expect(main(page).getByRole('alert')).toContainText('refused this key');
    await atEverySize(page, async () => {
      await expect(button(page, 'Save')).toBeVisible();
    });
  });

  await test.step('a saved key is never on the page again', async () => {
    await keyField(page).fill(KEY);
    await button(page, 'Save').click();
    await expect(main(page).getByText(SAVED, { exact: true })).toBeVisible();
    await page.reload();
    await expect(main(page).getByText(SAVED, { exact: true })).toBeVisible();
    expect(await page.content()).not.toContain(KEY);
    await button(page, 'Check key').click();
    await expect(main(page).getByText('The key works.')).toBeVisible();
    await atEverySize(page, async () => {
      await expect(button(page, 'Replace')).toBeVisible();
    });
  });

  await test.step('it is removed only after a question', async () => {
    await button(page, 'Remove key').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('delete it there too');
    await dialog.getByRole('button', { name: 'Remove key' }).click();
    await expect(keyField(page)).toBeVisible();
  });
});

test('a page opened earlier does not remove a newer key', async ({ page, context, signInAs }) => {
  await signInAs('it-admin');
  await open(page);
  await keyField(page).fill(KEY);
  await button(page, 'Save').click();
  await expect(main(page).getByText(SAVED, { exact: true })).toBeVisible();

  const other = await context.newPage();
  await open(other);
  await button(other, 'Replace').click();
  await main(other).getByLabel('New API key', { exact: true }).fill('sk_live_made-up-0002');
  await button(other, 'Save').click();
  await expect(main(other).getByText('Saved, ends in 0002', { exact: true })).toBeVisible();

  await button(page, 'Remove key').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove key' }).click();
  await expect(main(page).getByRole('alert')).toContainText('Something changed');
  await page.reload();
  await expect(main(page).getByText('Saved, ends in 0002', { exact: true })).toBeVisible();
});

test('an author cannot open the Creatium settings', async ({ page, signInAs }) => {
  await signInAs('author');
  await page.goto(PATH);
  await expect(
    main(page).getByRole('heading', { name: 'You do not have access to this page' }),
  ).toBeVisible();
  await expect(keyField(page)).toHaveCount(0);
});
