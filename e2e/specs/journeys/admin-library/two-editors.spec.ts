import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { collectPageProblems } from '../../../fixtures/page-problems';
import { LibraryPage } from '../../../pages/library-page';

test.skip(noMockApi, 'signs in through the mock API');

const VIDEO = 'Discovery questions that work';
const NEW_LINK = 'https://media.example.org/new.mp4';

async function editing(page: Page) {
  const library = new LibraryPage(page);
  await library.open();
  await library.chooseAction(VIDEO, 'Edit');
  const dialog = library.editDialog;
  const save = () => dialog.getByRole('button', { name: 'Save' }).click();
  return { library, dialog, save, link: dialog.getByRole('textbox', { name: 'Link' }) };
}

test('a refused save keeps what was typed beside what someone else saved', async ({
  page,
  context,
  signInAs,
}) => {
  await signInAs('admin');
  const second = await context.newPage();
  const problems = collectPageProblems(second);
  const stale = await editing(page);
  const other = await editing(second);
  await other.link.fill(NEW_LINK);
  await other.save();
  await expect(other.dialog).toHaveCount(0);

  const minutes = stale.dialog.getByRole('textbox', { name: /minutes/i });
  await minutes.fill('9');
  await stale.save();

  await expect(stale.dialog.getByRole('alert')).toContainText('changed since you opened it');
  await expect(stale.link).toHaveValue(NEW_LINK);
  await expect(minutes).toHaveValue('9');

  await stale.save();
  await expect(stale.dialog).toHaveCount(0);
  await stale.library.chooseAction(VIDEO, 'Edit');
  await expect(stale.link).toHaveValue(NEW_LINK);
  await expect(minutes).toHaveValue('9');
  expect(problems).toEqual([]);
});
