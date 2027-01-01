import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { addonAt, chooseAddonFile } from '../../../helpers/add-on-file';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const PATH = '/admin/settings/outside-tools';
const press = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true }).click();

test('an admin adds a tool from its file, and allows only some of what it asks for', async ({
  page,
  request,
  signInAs,
}) => {
  test.slow();
  const token = await signInAs('it-admin');
  await controlOutsideTools(request, token, 'takes_addons');
  await page.goto(PATH);
  await page.getByRole('button', { name: 'Add from a file' }).click();
  const dialog = page.getByRole('dialog');

  await test.step('a file that is no add-on, and one the server does not allow, are refused', async () => {
    await chooseAddonFile(page, 'not a file of a tool');
    await expect(dialog.getByText(/not an add-on we can use/)).toBeVisible();
    await chooseAddonFile(page, addonAt('elsewhere.example.org'));
    await expect(dialog.getByText(/to allow elsewhere\.example\.org/)).toBeVisible();
  });

  await test.step('it says who makes it and what it asks for, with nothing ticked', async () => {
    await chooseAddonFile(page, addonAt('quiz.example.org'));
    await expect(dialog.getByRole('heading', { name: 'Add Quiz by Example?' })).toBeVisible();
    await expect(dialog.getByText('Made by Example Learning')).toBeVisible();
    for (const box of await dialog.getByRole('checkbox').all()) {
      await expect(box).not.toBeChecked();
    }
    await expect(dialog.getByRole('checkbox', { name: 'Role' })).toHaveCount(0);
    await atEverySize(page, async () => {
      await expect(dialog.getByRole('checkbox', { name: 'Course completed' })).toBeVisible();
    });
    await dialog.getByText('Extra values it asks for').click();
    await expect(dialog.getByText('level', { exact: true })).toBeVisible();
    await expectSound(page);
  });

  await test.step('its maker gets the addresses, and the secret once', async () => {
    await dialog.getByRole('checkbox', { name: 'Name', exact: true }).check();
    await dialog.getByRole('checkbox', { name: 'Course completed' }).check();
    await press(page, 'Add tool');
    await expect(dialog.getByText(/^whsec_/)).toBeVisible();
    await expect(dialog.getByText('Client ID', { exact: true })).toBeVisible();
    await expectSound(page);
    await press(page, 'Done');
  });

  await test.step('it is in the list, and is not added twice', async () => {
    const row = page.getByRole('listitem').filter({ hasText: 'Quiz by Example' });
    await expect(row).toContainText('Add-on by Example Learning');
    await expect(row).toContainText("Gets the learner's name");
    await page.getByRole('button', { name: 'Add from a file' }).click();
    await chooseAddonFile(page, addonAt('quiz.example.org'));
    await expect(dialog.getByText(/You have this add-on already/)).toBeVisible();
    await press(page, 'Cancel');
  });

  await test.step('its addresses are not changed by hand', async () => {
    await page.getByRole('button', { name: 'Actions for Quiz by Example' }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await expect(dialog.getByText(/come from the file of its maker/)).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Login address' })).toHaveCount(0);
  });
});

test('there is no such button until whoever runs the server allows add-ons', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await page.goto(PATH);
  await expect(page.getByRole('button', { name: 'Add tool' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add from a file' })).toHaveCount(0);
});
