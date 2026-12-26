import { expect, test } from '../../../fixtures/test';
import { aPdfFile } from '../../../helpers/lesson-files-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { aZip } from '../../../helpers/zip-files';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { LessonFilePage } from '../../../pages/lesson-file-page';
import { LibraryPage } from '../../../pages/library-page';
import { ModulesPage } from '../../../pages/modules-page';

const FILE = 'File PDF, Word or slides';
const TITLE = 'Call notes template';
const DOCUMENT = ['[Content_Types].xml', 'word/document.xml'];

test.skip(noMockApi, 'signs in through the mock API');

test('a Word file goes in the library, and from there in a course', async ({
  page,
  signInAs,
  isMobile,
}, testInfo) => {
  const library = new LibraryPage(page);
  const upload = new LessonFilePage(page);
  const modules = new ModulesPage(page);
  await signInAs('author');
  await library.open();

  await test.step('it is added with its name', async () => {
    await library.button('Add to library').click();
    await expect(library.choice(FILE)).toBeVisible();
    await expectSound(page);
    if (isMobile) {
      await expectTouchTarget(library.choice(FILE), 'file');
    }
    await library.choice(FILE).click();
    await expect(library.dialogButton('Add to library')).toBeDisabled();
    await expectSound(page);
    await upload.choose(await aZip(testInfo, `${TITLE}.docx`, DOCUMENT));
    await expect(library.field('Title')).toHaveValue(TITLE);
    // The name is there at once, the file when the LMS has it.
    await expect(library.dialogButton('Add to library')).toBeEnabled();
    await expectSound(page);
    await library.dialogButton('Add to library').click();
    await expect(library.cards.first()).toContainText(`${TITLE}`);
    await expect(library.cards.first()).toContainText('Word, not in a course yet');
  });

  await test.step('it is found by its type', async () => {
    await library.chooseType('Files');
    await expect(library.cards).toHaveCount(1);
    await expect(library.cards.first()).toContainText(TITLE);
    await expectSound(page);
  });

  await test.step('Edit changes its name, Replace its file', async () => {
    await library.chooseAction(TITLE, 'Edit');
    await library.editDialog.getByRole('textbox', { name: 'Title' }).fill('Call notes');
    await expectSound(page);
    await library.editDialog.getByRole('button', { name: 'Save' }).click();
    await library.chooseAction('Call notes', 'Replace the file');
    await upload.choose(await aPdfFile(testInfo, 'Notes.pdf'));
    await upload.button('Replace').click();
    await expect(library.cards.first()).toContainText('PDF, not in a course yet');
  });

  await test.step('a course takes it from there', async () => {
    await modules.open(COURSES.divided);
    await modules.addFromLibrary('Call notes', D.practice);
    await expect(modules.item('Call notes')).toContainText('PDF');
  });
});
