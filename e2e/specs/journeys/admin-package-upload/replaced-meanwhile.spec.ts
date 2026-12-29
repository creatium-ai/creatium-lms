import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { controlPackages, packagesSeen } from '../../../helpers/packages-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { addWrittenLesson } from '../../../helpers/written-page';
import { aZip, SCORM } from '../../../helpers/zip-files';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D, LAB_ID } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';
import { PackageUploadPage } from '../../../pages/package-upload-page';

// Someone else replaces the package of a lesson while the page for that is open.

const THEIRS = 'Working at height, second edition';
const LONG = `${'Donaudampfschifffahrtsgesellschaft'.repeat(3)} ${'at height '.repeat(8)}`.trim();
const CHANGED = [/HTTP 409: .*\/package\/scorm\?seenPackage=/, /status of 409/];

test.skip(noMockApi, 'signs in through the mock API');

const mine = (testInfo: TestInfo): Promise<string> => aZip(testInfo, 'mine.zip', SCORM);

async function openLab(page: Page): Promise<{ modules: ModulesPage; upload: PackageUploadPage }> {
  const modules = new ModulesPage(page);
  await modules.open(COURSES.divided);
  await modules.choose(modules.itemMenu(D.lab), 'Replace the package');
  return { modules, upload: new PackageUploadPage(page, 'dialog') };
}

test('a lesson: the second admin is told, looks, and replaces the new one on purpose', async ({
  pageExpecting,
  request,
  signInAs,
  isMobile,
}, testInfo) => {
  const page = await pageExpecting(CHANGED);
  const token = await signInAs('author');
  const { modules, upload } = await openLab(page);
  await controlPackages(request, token, { op: 'replace', id: LAB_ID, title: THEIRS });

  await upload.choose(await mine(testInfo));
  await expect(upload.refused('mine.zip')).toBeFocused();
  await expect(upload.text(/Someone else changed the package here/)).toBeVisible();
  expect(await packagesSeen(request, token), 'the file was not taken in').toEqual([]);
  await expectSound(page);

  if (isMobile) {
    await expectTouchTarget(upload.lookAgain, 'Look again');
  }
  await upload.lookAgain.click();
  await expect(upload.thereNow).toBeFocused();
  await expect(upload.text(new RegExp(`“${THEIRS}”, added on`))).toBeVisible();
  await expectSound(page);

  if (isMobile) {
    await expectTouchTarget(upload.replaceAnyway, 'Replace it anyway');
  }
  await upload.replaceAnyway.click();
  await expect(upload.done).toBeFocused();
  await modules.courses.dialogButton('Done').click();
  await expect(modules.item(D.lab)).toContainText('SCORM package');
  expect(await packagesSeen(request, token)).toHaveLength(1);
});

test('a lesson: one that comes while the file is on its way is noticed at the end', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting(CHANGED);
  const token = await signInAs('author');
  await controlPackages(request, token, { op: 'hold', at: 'checking' });
  const { upload } = await openLab(page);
  await upload.choose(await mine(testInfo));
  await expect(upload.checking).toBeVisible();
  await controlPackages(request, token, { op: 'replace', id: LAB_ID, title: THEIRS });
  await controlPackages(request, token, { op: 'hold', at: null });
  await expect(upload.refused('mine.zip')).toBeFocused();
  await expect(upload.lookAgain).toBeVisible();
});

test('a course that is one part: the page says it at every size', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  test.slow();
  const page = await pageExpecting(CHANGED);
  const upload = new PackageUploadPage(page);
  const token = await signInAs('author');
  await upload.open(COURSES.packaged);
  await controlPackages(request, token, { op: 'replace', id: COURSES.packaged, title: LONG });
  await upload.choose(await mine(testInfo));
  await expect(upload.refused('mine.zip')).toBeFocused();
  await atEverySize(page, () => expect(upload.lookAgain).toBeVisible());
  await upload.lookAgain.click();
  await expect(upload.thereNow).toBeFocused();
  await atEverySize(page, () => expect(upload.replaceAnyway).toBeVisible());
  await upload.replaceAnyway.click();
  await expect(upload.done).toBeVisible();
});

test('a course that is one part: nothing can be sent while its package is not known', async ({
  pageExpecting,
  request,
  signInAs,
  isMobile,
}, testInfo) => {
  test.slow();
  const page = await pageExpecting(CHANGED);
  const upload = new PackageUploadPage(page);
  const token = await signInAs('author');
  await controlCourses(request, token, { op: 'refuse_modules' });
  await upload.open(COURSES.packaged);
  await atEverySize(page, () => expect(upload.unread).toBeVisible());
  await expect(upload.chooseFile).toHaveCount(0);
  if (isMobile) {
    await expectTouchTarget(upload.tryAgain, 'Try again');
  }
  await upload.tryAgain.click();
  await expect(upload.chooseFile).toBeVisible();

  // From here on it is compared again.
  await controlPackages(request, token, { op: 'replace', id: COURSES.packaged, title: THEIRS });
  await upload.choose(await mine(testInfo));
  await expect(upload.refused('mine.zip')).toBeFocused();
  expect(await packagesSeen(request, token), 'the file was not taken in').toEqual([]);
});

test('a written page: a package that someone else put into it is not replaced unseen', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  test.slow();
  const page = await pageExpecting(CHANGED);
  const token = await signInAs('author');
  const written = { token, courseId: COURSES.divided, title: 'Before you climb' };
  const { title, packBehind } = await addWrittenLesson(page, request, written);
  const modules = new ModulesPage(page);
  await modules.open(COURSES.divided);
  await modules.choose(modules.itemMenu(title), 'Change');
  await page.getByRole('button', { name: 'Add to the page' }).click();
  await page.getByRole('option', { name: 'SCORM package' }).click();
  const id = await packBehind();
  await controlPackages(request, token, { op: 'replace', id, title: THEIRS });

  const upload = new PackageUploadPage(page, 'dialog');
  await upload.choose(await mine(testInfo));
  await expect(upload.refused('mine.zip')).toBeFocused();
  expect(await packagesSeen(request, token), 'the file was not taken in').toEqual([]);
  await upload.lookAgain.click();
  await expect(upload.thereNow).toBeFocused();
  await expect(upload.text(new RegExp(`“${THEIRS}”, added on`))).toBeVisible();
  await atEverySize(page, () => expect(upload.replaceAnyway).toBeVisible());
  await upload.replaceAnyway.click();
  await expect(upload.done).toBeVisible();
  await expect(upload.done).toBeFocused();
  expect(await packagesSeen(request, token)).toHaveLength(1);
});
