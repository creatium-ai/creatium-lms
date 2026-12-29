import { expect, test } from '../../../fixtures/test';
import { arrive, loseNext } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { LibraryPage } from '../../../pages/library-page';

test.skip(noMockApi, 'signs in through the mock API');

const TOOLS = '/admin/settings/outside-tools';
const LINK = 'https://learn.example.org/price-talk';

test('a first request that arrives last leaves an item as its author changed it', async ({
  page,
  signInAs,
}) => {
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open();
  await library.startItem();
  await library.field('Link').fill(LINK);
  await library.field('Title').fill('Price talk, first words');
  const held = await loseNext(page, false);
  await library.dialogButton('Add to library').click();
  await expect(library.dialog.getByText(/could not be reached/)).toBeVisible();

  await library.field('Title').fill('Price talk');
  await library.dialogButton('Add to library').click();
  await expect(library.dialog).toHaveCount(0);
  await library.chooseAction('Price talk', 'Edit');
  await library.editDialog
    .getByRole('textbox', { name: 'Title' })
    .fill('Price talk, second edition');
  await library.editDialog.getByRole('button', { name: 'Save' }).click();
  await expect(library.editDialog).toHaveCount(0);

  await arrive(page, held());
  await page.reload();

  await expect(library.cards.filter({ hasText: 'Price talk' })).toHaveCount(1);
  await expect(library.cards.filter({ hasText: 'Price talk, second edition' })).toHaveCount(1);
  await expectSound(page);
});

test('words changed after a lost answer are saved on what the first try added', async ({
  page,
  signInAs,
}) => {
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open();
  await library.startItem();
  await library.field('Link').fill(LINK);
  await library.field('Title').fill('Opening a call');
  await loseNext(page, true);
  await library.dialogButton('Add to library').click();
  await expect(library.dialog.getByText(/could not be reached/)).toBeVisible();

  await library.field('Title').fill('Opening a call, better');
  await library.dialogButton('Add to library').click();

  await expect(library.dialog).toHaveCount(0);
  await expect(library.cards.filter({ hasText: 'Opening a call' })).toHaveCount(1);
  await expect(library.cards.filter({ hasText: 'Opening a call, better' })).toHaveCount(1);
});

test('a first request that arrives last leaves a tool as its admin changed it', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await new LibraryPage(page).open(TOOLS);
  await page.getByRole('button', { name: 'Add tool' }).click();
  const dialog = page.getByRole('dialog');
  const field = (name: string) => dialog.getByRole('textbox', { name, exact: true });
  await field('Name').fill('Studio, first name');
  await field('Login address').fill('https://studio.example.org/login');
  await field('Launch address').fill('https://studio.example.org/launch');
  await field('Key address').fill('https://studio.example.org/jwks');
  const held = await loseNext(page, false);
  await dialog.getByRole('button', { name: 'Add tool' }).click();
  await expect(dialog.getByRole('alert')).toContainText('could not reach the server');

  await field('Name').fill('Studio');
  await dialog.getByRole('button', { name: 'Add tool' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Actions for Studio' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await field('Name').fill('Studio, renamed');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);

  await arrive(page, held());
  await page.reload();

  await expect(page.getByRole('button', { name: 'Actions for Studio, renamed' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Actions for Studio/ })).toHaveCount(1);
});
