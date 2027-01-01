import { expect, test } from '../../../fixtures/learner';
import { addonAt, chooseAddonFile, nextAddonAt } from '../../../helpers/add-on-file';
import { noMockApi } from '../../../helpers/mock-api';
import { askOf, install, openTools, pick, QUIZ, QUIZ_HOST, rowOf } from './add-on';
import { takePicture } from './take-picture';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of an add-on that is installed from its file', async ({
  page,
  request,
  signInAs,
}) => {
  const dialog = page.getByRole('dialog');
  const box = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  await openTools(page, request, await signInAs('it-admin'));
  await page.getByRole('button', { name: 'Add from a file' }).click();
  await expect(dialog.getByRole('button', { name: 'Choose file' })).toBeVisible();
  await takePicture(page, 'addon-1-choose-file');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);

  await askOf(page, addonAt(QUIZ_HOST));
  await expect(dialog.getByRole('heading', { name: `Add ${QUIZ}?` })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await takePicture(page, 'addon-2-asks-nothing-ticked');
  await takePicture(page, 'addon-3-asks-about-everyone', box('Course completed'));

  await dialog.getByText('Extra values it asks for').click();
  const value = dialog.getByText('level', { exact: true });
  await expect(value).toBeVisible();
  await takePicture(page, 'addon-4-extra-values-open', value);

  await box('Name').check();
  await box('Course completed').check();
  await dialog.getByRole('button', { name: 'Add tool' }).click();
  const secret = dialog.getByText(/^whsec_/);
  await expect(secret).toBeVisible();
  await takePicture(page, 'addon-5-secret-once', secret);
  await takePicture(page, 'addon-6-addresses', dialog.getByText('Deployment ID', { exact: true }));

  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rowOf(page, QUIZ)).toContainText('Add-on by Example Learning');
  await takePicture(page, 'addon-7-in-the-list', rowOf(page, QUIZ));
});

test('pictures of an add-on that is updated from a newer file', async ({
  page,
  request,
  signInAs,
}) => {
  const dialog = page.getByRole('dialog');
  const box = (name: string) => dialog.getByRole('checkbox', { name, exact: true });
  await openTools(page, request, await signInAs('it-admin'));
  await install(page, addonAt(QUIZ_HOST));
  await pick(page, QUIZ, 'Update from a file');
  await expect(dialog.getByRole('heading', { name: `Update ${QUIZ}` })).toBeVisible();
  await takePicture(page, 'update-1-choose-file');

  await chooseAddonFile(page, nextAddonAt(QUIZ_HOST));
  const more = dialog.getByText(/^It now asks for more: Role, Person enrolled\./);
  await expect(more).toBeVisible();
  await expect(box('Name')).toBeChecked();
  await expect(box('Role')).not.toBeChecked();
  await takePicture(page, 'update-2-wants-more', more);
  await takePicture(page, 'update-3-new-ticks', box('Role'));

  await box('Role').check();
  await dialog.getByRole('button', { name: 'Update tool' }).click();
  await expect(dialog).toHaveCount(0);
  // The first one is only read out.
  const said = page.getByText('The tool was updated.').last();
  await expect(said).toBeVisible();
  await expect(rowOf(page, QUIZ)).toContainText('role');
  await takePicture(page, 'update-4-updated', said);
});
