import { expect, test } from '../../../fixtures/test';
import { addonAt, chooseAddonFile } from '../../../helpers/add-on-file';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlOutsideTools } from '../../../helpers/outside-tools-api';
import { expectSound } from '../../../helpers/sound';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin pauses an add-on, turns it back on and removes it', async ({
  page,
  request,
  signInAs,
}) => {
  test.slow();
  await controlOutsideTools(request, await signInAs('it-admin'), 'takes_addons');
  await page.goto('/admin/settings/outside-tools');
  await page.getByRole('button', { name: 'Add from a file' }).click();
  await chooseAddonFile(page, addonAt('quiz.example.org'));
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Add tool' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Quiz by Example' });
  const ask = async (what: string) => {
    await page.getByRole('button', { name: 'Actions for Quiz by Example' }).click();
    await page.getByRole('menuitem', { name: what, exact: true }).click();
  };
  // What asks for a yes is an alert dialog, which the role "dialog" does not find.
  const question = page.getByRole('alertdialog');

  await test.step('the page names what stops and what stays first', async () => {
    await ask('Pause');
    await expect(question.getByText(/^Nobody can open it/)).toBeVisible();
    await expectSound(page);
    await question.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(row).toContainText('Paused: it does nothing until you turn it back on');
    await atEverySize(page, async () => {
      await expect(row).toBeVisible();
    });
  });

  await test.step('it is turned back on', async () => {
    await ask('Turn back on');
    await question.getByRole('checkbox', { name: /^Do not send the messages/ }).check();
    await expectSound(page);
    await question.getByRole('button', { name: 'Turn back on' }).click();
    await expect(row).not.toContainText('Paused');
  });

  await test.step('it is removed, after what goes was said', async () => {
    await ask('Remove');
    await expect(question.getByText(/^This removes its access/)).toBeVisible();
    await question.getByRole('button', { name: 'Remove tool' }).click();
    await expect(row).toHaveCount(0);
  });
});
