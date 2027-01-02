import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { CLOUD_FILES } from '../../../mock-api/cloud-files';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { LessonFilePage } from '../../../pages/lesson-file-page';
import { LibraryPage } from '../../../pages/library-page';

test.skip(noMockApi, 'signs in through the mock API');

test('a file is copied from Google Drive, and one from OneDrive', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const library = new LibraryPage(page);
  const upload = new LessonFilePage(page);
  const token = await signInAs('author');
  const control = `http://localhost:${MOCK_API_PORT}/__cloud-files/control`;
  await request.post(control, { params: { token } });
  await library.open();
  const openFile = async () => {
    await library.button('Add to library').click();
    await library.choice('File PDF, Word or slides').click();
    await expect(upload.button('OneDrive')).toBeVisible();
  };

  await test.step('Google Drive gives the file that was picked there', async () => {
    await openFile();
    await expectSound(page);
    if (isMobile) {
      await expectTouchTarget(upload.button('Google Drive'), 'Google Drive');
    }
    const opened = page.waitForEvent('popup');
    await upload.button('Google Drive').click();
    await opened;
    await expect(upload.dialog.getByText(CLOUD_FILES.picked.name)).toBeVisible();
    await expect(upload.field('Title')).toHaveValue('Price list 2027');
    await expectSound(page);
    await library.dialogButton('Add to library').click();
    await expect(library.cards.first()).toContainText('Price list 2027');
  });

  await test.step('OneDrive shows its folders, and only what fits can be picked', async () => {
    await openFile();
    await upload.button('OneDrive').click();
    await expect(upload.dialog.getByRole('button', { name: /Every call/ })).toBeDisabled();
    await expectSound(page);
    await upload.dialog.getByRole('button', { name: /^Calls/ }).click();
    await upload.dialog.getByRole('button', { name: /Call plan/ }).click();
    await expect(upload.field('Title')).toHaveValue('Call plan');
    await library.dialogButton('Add to library').click();
    await expect(library.cards.first()).toContainText('Call plan');
  });
});
