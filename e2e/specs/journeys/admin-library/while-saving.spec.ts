import { type Locator, type Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlLibrary } from '../../../helpers/library-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { LIBRARY_PATH, LibraryPage } from '../../../pages/library-page';

const PRICING = 'Our pricing page';

test.skip(noMockApi, 'signs in through the mock API');

/** Holds every save until the test lets it go. */
async function holdSaves(page: Page): Promise<() => void> {
  let letGo = (): void => undefined;
  const answered = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  await page.route(`**${LIBRARY_PATH}*`, async (route) => {
    if (route.request().method() === 'POST') {
      await answered;
    }
    await route.continue();
  });
  return letGo;
}

/** Types on after Enter: nothing arrives, and the field keeps the focus. */
async function typesInVain(page: Page, form: Locator, says: string): Promise<void> {
  const title = form.getByRole('textbox', { name: 'Title' });
  const sent = await title.inputValue();
  await title.press('Enter');
  await expect(form.getByRole('status')).toHaveText(says);
  await expect(title).not.toBeEditable();
  await expect(title).toBeEnabled();
  await page.keyboard.type('xyz');
  await expect(title).toHaveValue(sent);
  await expect(title).toBeFocused();
  await expectSound(page);
}

test('an item takes no letters while it is saved, and can be typed in again when that fails', async ({
  page,
  signInAs,
  request,
}) => {
  const library = new LibraryPage(page);
  const token = await signInAs('admin');
  await library.open();
  await library.chooseAction(PRICING, 'Edit');
  const title = library.editDialog.getByRole('textbox', { name: 'Title' });
  await title.press('End');
  await page.keyboard.type(' 2');
  await controlLibrary(request, token, { op: 'fail', on: true });
  const letGo = await holdSaves(page);
  await typesInVain(page, library.editDialog, 'Saving…');
  letGo();
  await expect(library.editDialog.getByRole('alert')).toBeVisible();
  await expect(title).toBeFocused();
  await page.keyboard.type('!');
  await expect(title).toHaveValue(`${PRICING} 2!`);

  await controlLibrary(request, token, { op: 'fail', on: false });
  await title.press('Enter');
  await expect(library.main.getByText(`${PRICING} 2! is saved.`)).toBeVisible();
});

test('a new item is added as it was sent', async ({ page, signInAs }) => {
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open();
  await library.startItem();
  await library.field('Link').fill('https://learn.example.org/talk');
  await library.field('Title').fill('Price talk');
  const letGo = await holdSaves(page);
  await typesInVain(page, library.dialog, 'Adding…');
  letGo();
  await expect(library.dialog).toHaveCount(0);
  await expect(library.main.getByText('Price talk is in the library.')).toBeVisible();
});
