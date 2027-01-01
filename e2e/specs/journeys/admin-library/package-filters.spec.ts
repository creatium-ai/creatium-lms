import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlLibrary } from '../../../helpers/library-api';
import { noMockApi } from '../../../helpers/mock-api';
import { LIBRARY_PATH, LibraryPage } from '../../../pages/library-page';

test.skip(noMockApi, 'uses the mock library to supply packages');

async function chooseType(page: Page, option: string, name = 'Type'): Promise<void> {
  await page.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('keeps reusable package filters through saved links, archive and Own', async ({
  page,
  request,
  signInAs,
}) => {
  const library = new LibraryPage(page);
  const token = await signInAs('author');
  await controlLibrary(request, token, { op: 'packages' });
  await library.open();

  await library.search.fill('Fixture');
  await expect(page).toHaveURL(new RegExp(`${LIBRARY_PATH}\\?q=Fixture$`));
  await chooseType(page, 'SCORM packages');
  await expect(page).toHaveURL(new RegExp(`${LIBRARY_PATH}\\?q=Fixture&type=scorm$`));
  await expect(library.cards).toHaveCount(1);
  await expect(library.cards).toContainText('Fixture SCORM');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Type' })).toContainText('SCORM packages');

  await library.show('Archived');
  await expect(page).toHaveURL(/type=scorm&archived=1$/);
  await expect(library.cards).toHaveCount(0);
  await chooseType(page, 'cmi5 packages');
  await expect(library.cards).toHaveCount(1);
  await expect(library.cards).toContainText('Fixture archived cmi5');
  await library.chooseAction('Fixture archived cmi5', 'Restore');
  await expect(library.cards).toHaveCount(0);

  const types = page.getByRole('combobox', { name: 'Type', exact: true });
  await types.press('End');
  await expect(page.getByRole('option', { name: 'On their own', exact: true })).toBeVisible();
  await types.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${LIBRARY_PATH}/own\\?q=Fixture$`));
  await chooseType(page, 'cmi5 packages', 'Library type');
  await expect(page).toHaveURL(new RegExp(`${LIBRARY_PATH}\\?q=Fixture&type=cmi5$`));
  await expect(library.cards).toHaveCount(2);
  await expect(library.cards.filter({ hasText: 'Fixture archived cmi5' })).toHaveCount(1);
});
