import { expect, test } from '../../../fixtures/test';
import { addonAt, chooseAddonFile } from '../../../helpers/add-on-file';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

const ADDON = 'Quiz by Example';

test('an add-on is a kind of lesson of its own', async ({ page, request, signInAs }) => {
  test.slow();
  await controlOutsideTools(request, await signInAs('it-admin'), 'takes_addons');
  const dialog = page.getByRole('dialog');
  const modules = new ModulesPage(page);
  const { courses } = modules;

  await test.step('it is installed', async () => {
    await page.goto('/admin/settings/outside-tools');
    await page.getByRole('button', { name: 'Add from a file' }).click();
    await chooseAddonFile(page, addonAt('quiz.example.org'));
    await dialog.getByRole('button', { name: 'Add tool' }).click();
    await dialog.getByRole('button', { name: 'Done' }).click();
  });

  await test.step('it has a card in "Add content", with who makes it', async () => {
    await modules.open(COURSES.divided);
    await courses.askForItem(D.practice);
    const card = dialog.getByRole('button', { name: `${ADDON} By Example Learning` });
    await atEverySize(page, async () => {
      await card.scrollIntoViewIfNeeded();
      await expect(card).toBeVisible();
    });
    await card.click();
  });

  await test.step('a lesson of it is added without choosing a tool', async () => {
    await expect(page.getByRole('dialog', { name: `Add ${ADDON}` })).toBeVisible();
    await expect(dialog.getByText('Made by Example Learning.')).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Outside tool' })).toHaveCount(0);
    await expectSound(page);
    await courses.dialogField('Name').fill('Price quiz');
    await courses.dialogButton('Add lesson').click();
    await courses.dialogButton('Done').click();
    await expect(modules.item('Price quiz')).toContainText(ADDON);
  });
});
