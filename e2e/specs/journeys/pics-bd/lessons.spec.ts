import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { anOfficePath, aPdfFile } from '../../../helpers/lesson-files-api';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';
import { LessonFilePage } from '../../../pages/lesson-file-page';
import { ModulesPage } from '../../../pages/modules-page';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

const TEXT = 'Take the tour before you meet your team.';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of an author who puts two files in one lesson', async ({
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
  await modules.choose(modules.itemMenu('Prices'), 'Add more files');
  await upload.choose(await anOfficePath(testInfo, 'Plans.pptx', 'pptx'));
  await expect(upload.dialog.getByRole('listitem')).toHaveCount(2);
  await takePicture(page, 'files-1-author');

  await upload.button('Use these files').click();
  await expect(modules.item('Prices')).toContainText('2 files');
  await takePicture(page, 'files-2-in-the-course', modules.item('Prices'));
});

/** Writes above a lesson, and saves the course. */
async function writeAbove(page: Page, picture?: string): Promise<void> {
  const modules = new ModulesPage(page);
  await modules.open(COURSES.divided);
  await modules.choose(modules.itemMenu(D.tour), 'Add text above');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Text' }).fill(TEXT);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const text = modules.courses.main.getByText(TEXT);
  await expect(text).toBeVisible();
  if (picture) {
    await takePicture(page, picture, text);
  }
  await modules.next.click();
  await expect(modules.courses.main.getByRole('link', { name: 'Edit content' })).toBeVisible();
}

test('picture of a text between two lessons for its author', async ({ page, signInAs }) => {
  await signInAs('author');
  await writeAbove(page, 'text-1-author');
});

for (const { look, theme } of LOOKS) {
  test(`picture of several files for a learner in ${look}`, async ({ page, request, signInAs }) => {
    const learner = new LearnerModulesPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('files-learner');
    await learner.open(`/courses/${MODULE_COURSES.files}/items/${itemId('files', 4)}`);
    const files = learner.main.getByRole('list', { name: 'Files' });
    await expect(files.getByRole('listitem')).toHaveCount(3);
    await takePicture(page, `files-3-learner-${look}`, files);
  });

  test(`picture of a text between two lessons in ${look}`, async ({ page, request, signInAs }) => {
    const learner = new LearnerModulesPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('author');
    await writeAbove(page);
    await page.goto(`/courses/${COURSES.divided}/preview`);
    const text = learner.main.getByText(TEXT);
    // Atlas starts each module closed, and a press before the page is ready does nothing.
    const basics = learner.button(new RegExp(D.basics));
    await expect(async () => {
      if (look === 'atlas' && (await basics.getAttribute('aria-expanded')) === 'false') {
        await basics.click();
      }
      await expect(text).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await takePicture(page, `text-2-learner-${look}`, text);
  });

  test(`pictures of a lesson in short in ${look}`, async ({ page, request, signInAs }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('book-learner');
    await change(request, token, { action: 'explain-lessons' });
    await page.goto(`/courses/${MODULE_COURSES.book}/items/${itemId('book', 1)}`);
    const explain = page.getByRole('button', { name: 'Explain this lesson' });
    await expect(explain).toBeVisible();
    await takePicture(page, `short-1-offer-${look}`, explain);
    await explain.click();
    const point = page.getByText('Leaves, needles and bark differ.');
    await expect(point).toBeVisible();
    await takePicture(page, `short-2-answer-${look}`, point);
  });
}
