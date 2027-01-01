import { expect, test } from '../../../fixtures/learner';
import { stored } from '../../../helpers/learning';
import { anOfficePath, aPdfFile } from '../../../helpers/lesson-files-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { LESSON_FILES } from '../../../mock-api/lesson-files';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { LessonFilePage } from '../../../pages/lesson-file-page';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

const FOLDER = itemId('files', 4);

test('a learner opens a lesson with several files, and it is done', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('files-learner');
  await learner.open(`/courses/${MODULE_COURSES.files}/items/${FOLDER}`);
  const files = learner.main.getByRole('list', { name: 'Files' }).getByRole('listitem');
  await expect(files).toHaveCount(3);
  await expect(files.nth(0)).toContainText('Price list 2027.pdf');
  await expect(learner.itemCompleted).toBeVisible();
  await expect(learner.button('I have finished')).toHaveCount(0);
  expect((await stored(page.request, token, FOLDER)).completedAt).not.toBeNull();
  await expectSound(page);

  const { fileName } = LESSON_FILES.slides.file;
  const download = learner.button(`Download ${fileName}`);
  if (isMobile) {
    await expectTouchTarget(download, 'download');
  }
  const [saved] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(saved.suggestedFilename()).toBe(fileName);
});

test('an author puts two files in one lesson and changes their order', async ({
  page,
  signInAs,
}, testInfo) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const upload = new LessonFilePage(page);
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'File');
  await upload.choose(await aPdfFile(testInfo, 'Prices.pdf'));
  await courses.dialogButton('Add file').click();
  await courses.dialogButton('Done').click();

  await test.step('another file goes to the end', async () => {
    await modules.choose(modules.itemMenu('Prices'), 'Add more files');
    await expect(upload.dialog).toHaveAccessibleName('Files');
    await upload.choose(await anOfficePath(testInfo, 'Plans.pptx', 'pptx'));
    await expect(upload.dialog.getByRole('listitem')).toHaveCount(2);
    await expectSound(page);
  });

  await test.step('and then to the top', async () => {
    await modules.choose(upload.button('Actions for Plans.pptx'), 'Move up');
    await expect(upload.dialog.getByRole('listitem').first()).toContainText('Plans.pptx');
    await upload.button('Use these files').click();
    await expect(modules.item('Prices')).toContainText('2 files');
  });

  await test.step('it stays so once it is saved', async () => {
    await modules.next.click();
    await courses.heading('Review and publish').waitFor();
    await modules.open(COURSES.divided);
    await modules.choose(modules.itemMenu('Prices'), 'Change the files');
    await expect(upload.dialog.getByRole('listitem').first()).toContainText('Plans.pptx');
  });
});
