import { writeFile } from 'node:fs/promises';
import { expect, test } from '../../../fixtures/learner';
import {
  anOfficePath,
  aPdfFile,
  controlLessonFiles,
  lessonFilesLog,
} from '../../../helpers/lesson-files-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { aZip, LARGE_BYTES } from '../../../helpers/zip-files';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { DeletedCoursesPage } from '../../../pages/deleted-courses-page';
import { LessonFilePage } from '../../../pages/lesson-file-page';
import { ModulesPage } from '../../../pages/modules-page';

const UPLOAD = String.raw`/admin-api/lesson-files\?`;
const answered = (status: number): RegExp[] => [
  new RegExp(`HTTP ${status}: .*${UPLOAD}`),
  new RegExp(`status of ${status}`),
];
const STOPPED = new RegExp(String.raw`request failed: .*${UPLOAD}\S* \(net::ERR_ABORTED\)`);

test.skip(noMockApi, 'signs in through the mock API');

test('an author adds a PDF to a module, opens it and puts slides in its place', async ({
  page,
  context,
  signInAs,
  isMobile,
}, testInfo) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const upload = new LessonFilePage(page);
  await signInAs('author');
  await modules.open(COURSES.divided);

  await test.step('the file is sent once it is chosen, and names the lesson', async () => {
    await courses.startItem(D.practice, 'File');
    await expect(courses.dialog).toHaveAccessibleName('Add a file');
    await expect(courses.dialogButton('Add file')).toBeDisabled();
    await expectSound(page);
    if (isMobile) {
      await expectTouchTarget(upload.button('Choose a file'), 'choose a file');
    }
    await upload.choose(await aPdfFile(testInfo, 'Price list 2027.pdf'));
    await expect(courses.dialog.getByText('Price list 2027.pdf')).toBeVisible();
    await expect(courses.dialog.getByText(/^PDF, \d/).first()).toBeVisible();
    await expect(courses.dialogField('Name')).toHaveValue('Price list 2027');
    await expectSound(page);
    if (isMobile) {
      await expectTouchTarget(upload.button('Choose another'), 'choose another');
    }
  });

  await test.step('it is in the module, and stays there once it is saved', async () => {
    await courses.dialogField('Name').fill('What our plans cost');
    await courses.dialogButton('Add file').click();
    await expect(
      courses.dialog.getByText(`What our plans cost added to ${D.practice}.`),
    ).toBeVisible();
    await courses.dialogButton('Done').click();
    await expect(modules.item('What our plans cost')).toContainText('PDF');
    await expectSound(page);
    await modules.next.click();
    await courses.heading('Review and publish').waitFor();
    await modules.open(COURSES.divided);
    await expect(modules.item('What our plans cost')).toContainText('PDF');
  });

  await test.step('the author can open it', async () => {
    const opened = context.waitForEvent('request', (one) =>
      new URL(one.url()).pathname.startsWith('/admin-api/lesson-files/'),
    );
    await modules.choose(modules.itemMenu('What our plans cost'), 'Open the file');
    const answer = await (await opened).response();
    expect(answer?.status()).toBe(200);
    expect(answer?.headers()['content-type']).toBe('application/pdf');
    await Promise.all(context.pages().map((one) => (one === page ? undefined : one.close())));
  });

  await test.step('slides take its place, under the same name', async () => {
    await modules.choose(modules.itemMenu('What our plans cost'), 'Replace the file');
    await expect(upload.dialog).toHaveAccessibleName('Replace the file');
    await expectSound(page);
    await upload.choose(await anOfficePath(testInfo, 'Plans.pptx', 'pptx'));
    await upload.button('Replace').click();
    await expect(upload.dialog).toHaveCount(0);
    await expect(modules.item('What our plans cost')).toContainText('Slides');
  });
});

test('a file that is no PDF, Word file or slides is refused, and says why', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting(answered(415));
  const modules = new ModulesPage(page);
  const upload = new LessonFilePage(page);
  const token = await signInAs('author');
  await modules.open(COURSES.divided);
  await modules.courses.startItem(D.practice, 'File');

  await test.step('by its name, before anything is sent', async () => {
    await upload.choose(await aZip(testInfo, 'notes.zip', ['notes.txt']));
    await expect(upload.dialog.getByText(/^notes\.zip cannot be used\./)).toBeVisible();
    await expectSound(page);
    expect(await lessonFilesLog(request, token)).toEqual({ kept: 0, cut: 0 });
  });

  await test.step('by what is in it', async () => {
    const path = testInfo.outputPath('notes.pdf');
    await writeFile(path, 'Only some words');
    await upload.choose(path);
    await expect(upload.refused('notes.pdf')).toBeFocused();
    await expect(upload.dialog.getByText(/^It is not a PDF, \.docx or \.pptx\./)).toBeVisible();
    await expect(upload.button('Try again')).toHaveCount(0);
    await expect(upload.dialog).not.toContainText('mock unsupported_file');
    await expect(upload.button('Add file')).toBeDisabled();
    await expectSound(page);
  });

  await test.step('also a zip that only has the name of a Word file', async () => {
    await upload.choose(await aZip(testInfo, 'notes.docx', ['notes.txt', '[Content_Types].xml']));
    await expect(upload.refused('notes.docx')).toBeFocused();
    expect(await lessonFilesLog(request, token)).toEqual({ kept: 0, cut: 0 });
  });

  await test.step('and a better one can follow', async () => {
    await upload.choose(await aPdfFile(testInfo, 'notes.pdf'));
    await expect(upload.button('Add file')).toBeEnabled();
    await expect(upload.refused('notes.docx')).toHaveCount(0);
  });
});

test('without room the same file can be sent again', async ({
  pageExpecting,
  request,
  signInAs,
  isMobile,
}, testInfo) => {
  // To a browser every trouble of the LMS itself is a 500.
  const page = await pageExpecting(answered(500));
  const modules = new ModulesPage(page);
  const upload = new LessonFilePage(page);
  const token = await signInAs('author');
  await controlLessonFiles(request, token, { op: 'refuse', code: 'storage_unavailable' });
  await modules.open(COURSES.divided);
  await modules.courses.startItem(D.practice, 'File');
  await upload.choose(await aPdfFile(testInfo, 'Prices.pdf'));
  await expect(upload.dialog.getByText(/has no room for it right now/)).toBeVisible();
  await expectSound(page);
  if (isMobile) {
    await expectTouchTarget(upload.button('Try again'), 'try again');
  }

  await controlLessonFiles(request, token, { op: 'refuse', code: null });
  await upload.button('Try again').click();
  await expect(upload.button('Add file')).toBeEnabled();
  await expect(upload.field('Name')).toHaveValue('Prices');
});

test('a company with full storage is led to its deleted courses', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting(answered(409));
  const modules = new ModulesPage(page);
  const upload = new LessonFilePage(page);
  const token = await signInAs('author');
  await controlLessonFiles(request, token, { op: 'refuse', code: 'company_storage_limit' });
  await modules.open(COURSES.divided);
  await modules.courses.startItem(D.practice, 'File');
  await upload.choose(await aPdfFile(testInfo, 'Prices.pdf'));
  await expect(upload.refused('Prices.pdf')).toBeFocused();
  await expect(upload.button('Try again')).toBeVisible();
  const deleted = upload.dialog.getByRole('link', { name: 'See deleted courses' });
  await expectSound(page);
  await deleted.click();
  await expect(new DeletedCoursesPage(page).title).toBeVisible();
});

test('a lost file upload answer retries the same upload key', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting(answered(500));
  const modules = new ModulesPage(page);
  const upload = new LessonFilePage(page);
  const token = await signInAs('author');
  await controlLessonFiles(request, token, { op: 'lose', answers: true });
  await modules.open(COURSES.divided);
  await modules.courses.startItem(D.practice, 'File');
  const file = await aPdfFile(testInfo, 'Prices.pdf');
  const nextUpload = () =>
    page.waitForRequest(
      (sent) =>
        sent.method() === 'POST' && new URL(sent.url()).pathname === '/admin-api/lesson-files',
    );
  const first = nextUpload();
  await upload.choose(file);
  const key = new URL((await first).url()).searchParams.get('key');
  expect(key).toEqual(expect.stringMatching(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i));
  await expect(upload.dialog.getByText(/The LMS may keep it for a day\./)).toBeVisible();
  expect(await lessonFilesLog(request, token)).toEqual({ kept: 1, cut: 0 });
  await expectSound(page);

  await controlLessonFiles(request, token, { op: 'lose', answers: false });
  const retry = nextUpload();
  await upload.button('Try again').click();
  expect(new URL((await retry).url()).searchParams.get('key') === key).toBe(true);
  await expect(upload.button('Add file')).toBeEnabled();

  await upload.button('Choose another').click();
  const another = nextUpload();
  await upload.choose(file);
  const nextKey = new URL((await another).url()).searchParams.get('key');
  expect(nextKey).toEqual(expect.stringMatching(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i));
  expect(nextKey === key).toBe(false);
  await expect(upload.button('Add file')).toBeEnabled();
});

test('closing the window asks first, then stops the upload', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting([STOPPED]);
  const modules = new ModulesPage(page);
  const upload = new LessonFilePage(page);
  const token = await signInAs('author');
  await controlLessonFiles(request, token, { op: 'hold', at: 'sending' });
  await modules.open(COURSES.divided);
  await modules.courses.startItem(D.practice, 'File');
  await upload.choose(await aPdfFile(testInfo, 'large.pdf', LARGE_BYTES));
  await expect(upload.bar).toBeVisible();
  await expectSound(page);

  await page.keyboard.press('Escape');
  await expect(upload.question).toContainText('Stop sending the file?');
  await expectSound(page);
  await upload.question.getByRole('button', { name: 'Stay here' }).click();
  await expect(upload.bar).toBeVisible();

  await page.keyboard.press('Escape');
  await upload.question.getByRole('button', { name: 'Close anyway' }).click();
  await expect(upload.dialog).toHaveCount(0);
  await controlLessonFiles(request, token, { op: 'hold', at: null });
  await expect.poll(() => lessonFilesLog(request, token)).toEqual({ kept: 0, cut: 1 });
});
