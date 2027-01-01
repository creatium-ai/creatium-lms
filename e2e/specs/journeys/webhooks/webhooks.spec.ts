import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const PATH = '/admin/settings/webhooks';
const HOST = 'hooks.example.test';
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('an admin adds an address, tests it, changes it and removes it', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs('it-admin');
  await page.goto('/admin/settings?tab=connections');
  await page.getByRole('main').getByRole('link', { name: 'Webhooks' }).click();
  await expect(page).toHaveURL(PATH);
  const main = page.getByRole('main');
  await expect(main.getByText('No webhooks')).toBeVisible();
  await expectSound(page);

  await test.step('an address that cannot be reached is refused', async () => {
    await press(page, 'Add webhook');
    await page.getByRole('textbox', { name: 'Address' }).fill('https://10.0.0.1/lms');
    await press(page, 'Add');
    await expect(page.getByText(/cannot be reached from the internet/)).toBeVisible();
    await expectSound(page);
  });

  await test.step('the secret is shown once', async () => {
    await page.getByRole('textbox', { name: 'Address' }).fill(`https://${HOST}/lms`);
    const ids = page.getByRole('combobox', { name: 'Ids for people' });
    await ids.click();
    await page.getByRole('option', { name: 'This is the system that manages our people' }).click();
    await expect(page.getByText(/can tell who each person is/)).toBeVisible();
    await ids.click();
    await page.getByRole('option', { name: 'Typing practice' }).click();
    await press(page, 'Add');
    await expect(page.getByText(/^whsec_/)).toBeVisible();
    await expectSound(page);
    await press(page, 'Done');
    await expect(main.getByRole('heading', { name: `https://${HOST}/lms` })).toBeVisible();
    await expect(main.getByText('Same ids for people as Typing practice')).toBeVisible();
    await page.reload();
    await expect(page.getByText(/^whsec_/)).toHaveCount(0);
  });

  await test.step('a test is sent, and is in the list', async () => {
    await press(page, `Send a test: ${HOST}`);
    const last = main.getByRole('list', { name: `Last messages: ${HOST}` });
    await expect(last.getByRole('listitem')).toContainText('Arrived');
    await atEverySize(page, async () => {
      await expect(last.getByRole('listitem')).toHaveCount(1);
    });
  });

  await test.step('what is sent is changed', async () => {
    await press(page, `Change: ${HOST}`);
    await page.getByRole('checkbox', { name: 'Person enrolled' }).uncheck();
    await press(page, 'Save');
    await expect(main.getByText('Course completed, Certificate given')).toBeVisible();
  });

  await test.step('a new secret is shown once, and the old one works for a day', async () => {
    await press(page, `New secret: ${HOST}`);
    await expect(page.getByText(/For 24 hours they are signed with the old one too/)).toBeVisible();
    await expectSound(page);
    await press(page, 'Make a new secret');
    await expect(page.getByText(/^whsec_/)).toBeVisible();
    await press(page, 'Done');
    await expect(page.getByText(/^whsec_/)).toHaveCount(0);
    await expect(main.getByText(/Also signed with the old secret until/)).toBeVisible();
    await expectSound(page);
  });

  await test.step('it is removed after a question', async () => {
    await press(page, `Remove: ${HOST}`);
    await press(page, 'Remove webhook');
    await expect(main.getByText('No webhooks')).toBeVisible();
  });
});

test('a manager cannot open the webhooks', async ({ page, signInAs }) => {
  await signInAs('manager');
  await page.goto(PATH);
  await expect(page.getByRole('heading', { name: /do not have access/ })).toBeVisible();
});
