import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { LOOKS, settingsCard } from './looks';
import { takePicture } from './take-picture';

const PLACE = '/admin/settings/badges';
const BADGE = 'First aid';
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test.skip(noMockApi, 'signs in through the mock API');

async function fillBadge(page: Page): Promise<void> {
  await page.goto(PLACE);
  await press(page, 'Add a badge');
  await page.getByRole('textbox', { name: 'Name' }).fill(BADGE);
  await page.getByRole('textbox', { name: 'What it is for' }).fill('Finished the training.');
  await page.getByRole('radio', { name: 'Shield' }).check();
  await page.getByRole('radio', { name: 'Only from an admin' }).check();
}

async function saveAndGive(page: Page): Promise<void> {
  await press(page, 'Save');
  await expect(page.getByText('Nobody has it yet.')).toBeVisible();
  await press(page, 'Give to a person');
  const dialog = page.getByRole('dialog', { name: 'Give this badge' });
  await dialog.getByRole('button', { name: /^Person/ }).click();
  await page.getByRole('combobox', { name: 'Find a person' }).fill('li wei');
  await page.getByRole('option', { name: /Li Wei/ }).click();
  await dialog.getByRole('button', { name: 'Give badge' }).click();
  const people = page.getByRole('list', { name: 'People with this badge' });
  await expect(people.getByText('Li Wei', { exact: true })).toBeVisible();
}

test('pictures of an admin who makes a badge and gives it', async ({ page, signInAs }) => {
  await signInAs('it-admin');
  await fillBadge(page);
  await takePicture(page, 'badges-1-form');
  await saveAndGive(page);
  await takePicture(page, 'badges-2-who-has-it');
  await page.goto(PLACE);
  await expect(page.getByRole('main').getByText(BADGE, { exact: true })).toBeVisible();
  await takePicture(page, 'badges-3-list');
});

for (const { look, theme } of LOOKS) {
  test(`pictures of a badge and its public page in ${look}`, async ({
    page,
    request,
    signInAs,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    await fillBadge(page);
    await saveAndGive(page);

    await signInAs('learner');
    const mine = await settingsCard(page, look, 'Badges');
    await expect(mine.getByText(BADGE, { exact: true })).toBeVisible();
    await mine.getByRole('switch', { name: `Public page: ${BADGE}` }).click();
    const link = mine.getByRole('link', { name: /^Open page/ });
    await expect(link).toBeVisible();
    await takePicture(page, `badges-4-mine-${look}`, mine);

    await page.goto((await link.getAttribute('href')) ?? '');
    await expect(page.getByRole('heading', { name: BADGE })).toBeVisible();
    await takePicture(page, `badges-5-public-page-${look}`);
  });
}
