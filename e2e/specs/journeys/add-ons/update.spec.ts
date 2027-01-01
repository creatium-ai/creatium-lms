import { expect, test } from '../../../fixtures/test';
import { addonAt, chooseAddonFile, nextAddonAt } from '../../../helpers/add-on-file';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

const HOST = 'quiz.example.org';

test('an admin updates an add-on, and is asked again about what it wants more', async ({
  page,
  request,
  signInAs,
}) => {
  test.slow();
  await controlOutsideTools(request, await signInAs('it-admin'), 'takes_addons');
  await page.goto('/admin/settings/outside-tools');
  await page.getByRole('button', { name: 'Add from a file' }).click();
  await chooseAddonFile(page, addonAt(HOST));
  const dialog = page.getByRole('dialog');
  const box = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  await box('Name').check();
  await dialog.getByRole('button', { name: 'Add tool' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Quiz by Example' });
  const openUpdate = async () => {
    await page.getByRole('button', { name: 'Actions for Quiz by Example' }).click();
    await page.getByRole('menuitem', { name: 'Update from a file' }).click();
  };

  await test.step('the same file changes nothing', async () => {
    await openUpdate();
    await expect(dialog.getByRole('heading', { name: 'Update Quiz by Example' })).toBeVisible();
    await chooseAddonFile(page, addonAt(HOST));
    await expect(dialog.getByText(/You have this add-on already/)).toBeVisible();
  });

  await test.step('it says what changes, and ticks only what was allowed before', async () => {
    await chooseAddonFile(page, nextAddonAt(HOST));
    await expect(dialog.getByText(/^It now asks for more: Role, Person enrolled\./)).toBeVisible();
    await expect(dialog.getByText('It opens at other addresses.')).toBeVisible();
    await expect(box('Name')).toBeChecked();
    await expect(box('Role')).not.toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: 'Person enrolled' })).not.toBeChecked();
    await atEverySize(page, async () => {
      await expect(dialog.getByRole('button', { name: 'Update tool' })).toBeVisible();
    });
    await expectSound(page);
  });

  await test.step('its maker gets a secret as it is told about everyone for the first time', async () => {
    await box('Role').check();
    await dialog.getByRole('checkbox', { name: 'Person enrolled' }).check();
    await dialog.getByRole('button', { name: 'Update tool' }).click();
    await expect(dialog.getByRole('heading', { name: 'Quiz by Example is updated' })).toBeVisible();
    await expect(dialog.getByText(/^whsec_/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Done' }).click();
    // Twice on the page: once to be read out, and once to be seen.
    await expect(page.getByText('The tool was updated.').last()).toBeVisible();
    await expect(row).toContainText('role');
  });

  await test.step('back to the file before, it loses what that one does not ask for', async () => {
    await openUpdate();
    await chooseAddonFile(page, addonAt(HOST));
    await expect(dialog.getByText(/and loses it: Role, Person enrolled\./)).toBeVisible();
    await dialog.getByRole('button', { name: 'Update tool' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).not.toContainText('role');
  });
});
