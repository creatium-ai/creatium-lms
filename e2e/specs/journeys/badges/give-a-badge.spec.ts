import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const PLACE = '/admin/settings/badges';
const BADGE = 'First aid';
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('an admin makes a badge and gives it, and the learner has it and makes it public', async ({
  page,
  browser,
  baseURL,
  signInAs,
}) => {
  await signInAs('it-admin');

  await test.step('the admin makes it', async () => {
    await page.goto(PLACE);
    await expect(page.getByText('No badges yet')).toBeVisible();
    await expectSound(page);
    await press(page, 'Add a badge');
    await page.getByRole('textbox', { name: 'Name' }).fill(BADGE);
    await page.getByRole('textbox', { name: 'What it is for' }).fill('Finished the training.');
    await page.getByRole('radio', { name: 'Shield' }).check();
    await page.getByRole('radio', { name: 'Only from an admin' }).check();
    await expectSound(page);
    await press(page, 'Save');
    await expect(page).toHaveURL(/\/admin\/settings\/badges\/[0-9a-f-]{36}$/);
  });

  await test.step('and gives it to one person', async () => {
    await expect(page.getByText('Nobody has it yet.')).toBeVisible();
    await press(page, 'Give to a person');
    const dialog = page.getByRole('dialog', { name: 'Give this badge' });
    await dialog.getByRole('button', { name: /^Person/ }).click();
    await page.getByRole('combobox', { name: 'Find a person' }).fill('li wei');
    await page.getByRole('option', { name: /Li Wei/ }).click();
    await dialog.getByRole('button', { name: 'Give badge' }).click();
    const people = page.getByRole('list', { name: 'People with this badge' });
    await expect(people.getByText('Li Wei', { exact: true })).toBeVisible();
    await expectSound(page);
  });

  await test.step('the learner sees it', async () => {
    await signInAs('learner');
    await page.goto('/settings');
    const mine = page.getByRole('region', { name: 'Badges' });
    await expect(mine.getByText(BADGE, { exact: true })).toBeVisible();
    await expect(mine.getByText('Finished the training.')).toBeVisible();
    await expectSound(page);
  });

  await test.step('and makes it public, until they turn that off', async () => {
    const control = page.getByRole('switch', { name: `Public page: ${BADGE}` });
    await expect(control).not.toBeChecked();
    await control.click();
    const link = page.getByRole('link', { name: /^Open page/ });
    const address = (await link.getAttribute('href')) ?? '';
    await expectSound(page);

    // Somebody who never signed in here.
    const context = await browser.newContext({ baseURL });
    const visitor = await context.newPage();
    const answer = await visitor.goto(address);
    expect(answer?.headers()).toMatchObject({
      'x-robots-tag': 'noindex, nofollow, noarchive',
      'referrer-policy': 'no-referrer',
    });
    const main = visitor.getByRole('main');
    await expect(visitor.getByRole('heading', { name: BADGE })).toBeVisible();
    await expect(main.getByText('Li Wei', { exact: true })).toBeVisible();
    await expect(main.getByText(/^Given by Northwind on/)).toBeVisible();
    await expect(main).not.toContainText('@');
    await expectSound(visitor);

    await control.click();
    const question = page.getByRole('alertdialog', { name: 'Turn off the public page?' });
    await question.getByRole('button', { name: 'Turn off' }).click();
    await expect(control).not.toBeChecked();
    expect((await visitor.reload())?.status()).toBe(404);
    await expect(main).toHaveText('Not found');
    await context.close();
  });
});

test('an admin uploads a picture for a badge, and takes it away again', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto(`${PLACE}/new`);
  await page.getByRole('textbox', { name: 'Name' }).fill('Ladders');
  await page.getByRole('textbox', { name: 'What it is for' }).fill('Can use a ladder safely.');
  await page.getByRole('radio', { name: 'Only from an admin' }).check();
  const own = page.getByRole('group', { name: 'Your own picture' });
  const choosing = page.waitForEvent('filechooser');
  await own.getByRole('button', { name: 'Choose a picture' }).click();
  // The page as it looks now serves as the picture, so that none has to be kept here.
  const buffer = await page.screenshot();
  await (await choosing).setFiles({ name: 'own.png', mimeType: 'image/png', buffer });
  await expect(own.locator('img')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Shield' })).toHaveCount(0);
  await expectSound(page);
  await press(page, 'Save');
  await expect(page).toHaveURL(/\/admin\/settings\/badges\/[0-9a-f-]{36}$/);

  await page.reload();
  const width = () => own.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth);
  await expect.poll(width).toBe(256);
  await press(page, 'Remove');
  await press(page, 'Save');
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Round' })).toBeChecked();
  await expect(own.locator('img')).toHaveCount(0);
});

test('whoever does not manage the company has no way to its badges', async ({ page, signInAs }) => {
  await signInAs('manager');
  await page.goto(PLACE);
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});
