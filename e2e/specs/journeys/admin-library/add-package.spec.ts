import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPackages } from '../../../helpers/packages-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { aZip, SCORM } from '../../../helpers/zip-files';
import { LibraryPage } from '../../../pages/library-page';

/** What the mock API says every package calls itself. */
const TITLE = 'Working at height, the basics';
const TILE = /^SCORM, cmi5 or H5P package/;
const LONG = 240_000;

test.skip(noMockApi, 'signs in through the mock API');

const tileOf = (library: LibraryPage): Locator =>
  library.chooser.getByRole('button', { name: TILE });

async function openUpload(library: LibraryPage): Promise<void> {
  await library.open();
  await library.button('Add to library').click();
  await tileOf(library).click();
  await expect(library.dialog).toBeVisible();
}

async function choose(page: Page, library: LibraryPage, testInfo: TestInfo): Promise<void> {
  const file = await aZip(testInfo, 'working at height.zip', SCORM);
  const picker = page.waitForEvent('filechooser');
  await library.dialogButton('Choose a file').click();
  await (await picker).setFiles(file);
}

const added = (library: LibraryPage): Locator => library.cards.filter({ hasText: TITLE });

test('an author adds a package to the library', async ({ page, request, signInAs }, testInfo) => {
  const library = new LibraryPage(page);
  await controlPackages(request, await signInAs('author'), { op: 'library', on: true });
  await openUpload(library);
  await expectSound(page);

  await choose(page, library, testInfo);
  await expect(library.dialog).toHaveCount(0);
  await expect(library.main.getByText(`${TITLE} is in the library.`)).toBeVisible();
  await expect(added(library)).toHaveCount(1);
  await expect(added(library)).toContainText('SCORM package');
  await expect(library.button('Add to library')).toBeFocused();
  await expectSound(page);
});

test('a package whose answer was lost is sent again, and is there once', async ({
  page,
  request,
  signInAs,
}, testInfo) => {
  const library = new LibraryPage(page);
  await controlPackages(request, await signInAs('author'), { op: 'library', on: true });
  await openUpload(library);
  await loseAnswers(page, '/admin-api/library/package/**', { count: 1 });

  await choose(page, library, testInfo);
  await expect(library.dialog.getByText('We couldn’t confirm the upload')).toBeFocused();
  await expectSound(page);
  await library.dialogButton('Try again').click();
  await expect(library.dialog).toHaveCount(0);
  await expect(added(library)).toHaveCount(1);
});

test('a server that keeps no packages in the library does not offer it', async ({
  page,
  signInAs,
}) => {
  const library = new LibraryPage(page);
  await signInAs('author');
  await library.open();
  await library.button('Add to library').click();
  await expect(library.choice('Upload a package')).toBeVisible();
  await expect(tileOf(library)).toHaveCount(0);
});

test('the choice and the upload fit every screen', async ({ page, request, signInAs }) => {
  test.setTimeout(LONG);
  const library = new LibraryPage(page);
  await controlPackages(request, await signInAs('author'), { op: 'library', on: true });
  await library.open();
  await library.button('Add to library').click();
  await atEverySize(page, () => expectTouchTarget(tileOf(library), 'package'));
  await tileOf(library).click();
  await atEverySize(page, () => expect(library.dialogButton('Choose a file')).toBeInViewport());
});
