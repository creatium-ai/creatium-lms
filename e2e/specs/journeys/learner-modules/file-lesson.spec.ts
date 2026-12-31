import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { change, stored } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { LESSON_FILES } from '../../../mock-api/lesson-files';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerModulesPage } from '../../../pages/learner-modules-page';

// The small browser that tests run in has no viewer for a PDF. The whole one does, as people's do.
test.use({ channel: 'chromium' });
test.skip(noMockApi, 'signs in through the mock API');

const COURSE = `/courses/${MODULE_COURSES.files}`;
const at = (place: number): string => `${COURSE}/items/${itemId('files', place)}`;
const FILE = `/learner-api/me/courses/${MODULE_COURSES.files}/items/${itemId('files', 1)}/file`;

/** Whether this learner's lesson is done, as the API has it. */
const isDone = async (page: Page, token: string, place: number): Promise<boolean> =>
  (await stored(page.request, token, itemId('files', place))).completedAt !== null;

// The viewer is a part of the browser that asks for the file a second time by itself.
const VIEWER = /^request failed: chrome-extension:\/\/\S+ \(net::ERR_ABORTED\)$/;
// Whoever goes on before the PDF has all come in stops the rest of it.
const LEFT_EARLY = /^request failed: \S+\/items\/\S+\/file\?\S+ \(net::ERR_ABORTED\)$/;

test('a PDF is read in the lesson, and done when the learner says so', async ({
  pageExpecting,
  context,
  signInAs,
  isMobile,
}) => {
  const page = await pageExpecting([VIEWER]);
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('files-learner');
  await learner.open(at(1));
  await expect(learner.heading('Price list 2027')).toBeVisible();
  const finished = learner.button('I have finished');
  await expect(finished).toBeVisible();

  if (isMobile) {
    // A phone's browser shows no PDF in a page, so there is no empty frame.
    await expect(learner.frame).toHaveCount(0);
    await expect(learner.main.getByText('Price list 2027.pdf')).toBeVisible();
    await expect(learner.main.getByText(/^PDF, /)).toBeVisible();
    await expectTouchTarget(learner.button(/^Open/), 'open');
    await expectTouchTarget(finished, 'finished');
  } else {
    await expect(learner.frame).toHaveAttribute('src', new RegExp(`^${FILE}`));
    await expect(learner.link(/^Open in a new tab/)).toHaveAttribute('target', '_blank');
  }
  await expectSound(page);

  await test.step('it opens in a tab of its own, and that is not yet done', async () => {
    const opener = isMobile ? learner.button(/^Open/) : learner.link(/^Open in a new tab/);
    const [tab] = await Promise.all([context.waitForEvent('page'), opener.click()]);
    await tab.close();
    expect(await isDone(page, token, 1)).toBe(false);
  });

  let asked = 0;
  page.on('request', (one) => (asked += one.url().includes(FILE) ? 1 : 0));
  await finished.click();
  await expect(learner.itemCompleted).toBeVisible();
  expect(await isDone(page, token, 1)).toBe(true);
  // The reader stays at the page they were on.
  expect(asked).toBe(0);
  await expectSound(page);
});

test('the file arrives as the LMS sent it, whole or in parts', async ({ page, signInAs }) => {
  await signInAs('files-learner');
  const { body } = LESSON_FILES.pdf;
  const whole = await page.request.get(FILE);
  expect(whole.status()).toBe(200);
  expect(await whole.body()).toEqual(body);
  const headers = whole.headersArray();
  const all = (name: string) =>
    headers.filter((one) => one.name.toLowerCase() === name).map(({ value }) => value);
  expect(all('content-type')).toEqual(['application/pdf']);
  expect(all('x-content-type-options')).toEqual(['nosniff']);
  expect(all('x-frame-options')).toEqual(['SAMEORIGIN']);
  expect(all('content-disposition')).toEqual([expect.stringMatching(/^inline;/)]);
  expect(all('content-security-policy')).toEqual([expect.stringContaining("default-src 'none'")]);

  const part = await page.request.get(FILE, { headers: { range: 'bytes=0-4' } });
  expect(part.status()).toBe(206);
  expect(part.headers()['content-range']).toBe(`bytes 0-4/${body.length}`);
  expect(await part.text()).toBe('%PDF-');

  const saved = await page.request.get(`${FILE}?download=true`);
  expect(saved.headers()['content-disposition']).toMatch(/^attachment;/);
  // The other pages keep the rules they had.
  const lesson = await page.request.get(at(1));
  expect(lesson.headers()['x-frame-options']).toBe('SAMEORIGIN');
  expect(lesson.headers()['content-security-policy']).toBe("frame-ancestors 'self'");
});

test('slides are downloaded, and done when the learner says so', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('files-learner');
  await learner.open(at(3));
  const { fileName } = LESSON_FILES.slides.file;
  await expect(learner.main.getByText(fileName)).toBeVisible();
  await expect(learner.main.getByText(/^Slides, /)).toBeVisible();
  await expectSound(page);
  if (isMobile) {
    await expectTouchTarget(learner.button('Download'), 'download');
  }

  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    learner.button('Download').click(),
  ]);
  expect(saved.suggestedFilename()).toBe(fileName);
  expect(await isDone(page, token, 3)).toBe(false);

  await learner.button('I have finished').click();
  await expect(learner.itemCompleted).toBeVisible();
  expect(await isDone(page, token, 3)).toBe(true);
});

test('a lesson that did not open can be tried again', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting([/500/]);
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('files-learner');
  await change(request, token, { action: 'fail-launches', count: 1 });
  await learner.open(at(2));
  await expect(learner.main.getByText('The file could not be opened.')).toBeVisible();
  await expectSound(page);
  await learner.button('Try again').click();
  await expect(learner.button('Download')).toBeVisible();
});

test('a file that was replaced meanwhile is never sent in place of the one shown', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting([/409/]);
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('files-learner');
  await learner.open(at(2));
  await expect(learner.main.getByText(LESSON_FILES.word.file.fileName)).toBeVisible();
  await change(request, token, { action: 'replace-file', courseId: itemId('files', 2) });

  let downloads = 0;
  page.on('download', () => (downloads += 1));
  await learner.button('Download').click();
  const { fileName } = LESSON_FILES.slides.file;
  await expect(learner.main.getByText(fileName)).toBeVisible();
  expect(downloads).toBe(0);
  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    learner.button('Download').click(),
  ]);
  expect(saved.suggestedFilename()).toBe(fileName);
});

test('a tab for a file that was replaced shows the lesson as it is now', async ({
  pageExpecting,
  context,
  request,
  signInAs,
  isMobile,
}) => {
  const page = await pageExpecting([VIEWER, LEFT_EARLY, /409/]);
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('files-learner');
  await learner.open(at(1));
  const opener = isMobile ? learner.button(/^Open/) : learner.link(/^Open in a new tab/);
  await expect(opener).toBeVisible();
  await change(request, token, { action: 'replace-file', courseId: itemId('files', 1) });
  const [tab] = await Promise.all([context.waitForEvent('page'), opener.click()]);
  await tab.waitForURL(`**${at(1)}`);
  const { fileName } = LESSON_FILES.slides.file;
  await expect(new LearnerModulesPage(tab).main.getByText(fileName)).toBeVisible();
  await expect(learner.main.getByText(fileName)).toBeVisible();
  await expect(learner.frame).toHaveCount(0);
});

test('a file lesson that waits for another is locked, and its file is not given', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting([VIEWER, LEFT_EARLY]);
  const learner = new LearnerModulesPage(page);
  const token = await signInAs('files-learner');
  await change(request, token, { action: 'in-order', courseId: MODULE_COURSES.files });
  const waiting = `/learner-api${at(2).replace('/courses', '/me/courses')}/file`;

  await test.step('it says what it waits for, and has no way to the file', async () => {
    await learner.open(at(2));
    await expect(learner.main.getByText('This lesson is not open yet')).toBeVisible();
    await expect(learner.main).toContainText('Opens after Price list 2027');
    await expect(learner.button(/^(Download|Open|I have finished)/)).toHaveCount(0);
    await expect(learner.main.getByText(LESSON_FILES.word.file.fileName)).toHaveCount(0);
    await expect(learner.frame).toHaveCount(0);
    expect((await page.request.get(waiting)).status()).toBe(404);
    await expectSound(page);
  });

  await test.step('it opens once the PDF before it is finished', async () => {
    await learner.link('Go to Price list 2027').click();
    await learner.button('I have finished').click();
    await expect(learner.next).toHaveAccessibleName('Next lesson: Call notes template');
    await learner.next.click();
    await expect(learner.button('Download')).toBeVisible();
    expect((await page.request.get(waiting)).status()).toBe(200);
  });
});

test('only who may open the lesson gets its file', async ({ page, signInAs }) => {
  const { fileId } = LESSON_FILES.pdf.file;
  const inCourse = (courseId: string) =>
    `/learner-api/me/courses/${courseId}/items/${itemId('files', 1)}/file`;
  const status = async (address: string) => (await page.request.get(address)).status();
  const asAuthor = `/admin-api/lesson-files/${fileId}/file`;

  await signInAs('files-learner');
  expect(await status(FILE)).toBe(200);
  expect(await status(inCourse(MODULE_COURSES.onboarding))).toBe(404);
  expect(await status(asAuthor)).toBe(403);
  expect((await page.request.head(inCourse(MODULE_COURSES.onboarding))).status()).toBe(404);

  await signInAs('modules-learner');
  expect(await status(FILE)).toBe(404);
  await signInAs('author');
  expect(await status(asAuthor)).toBe(200);
  // An admin of another company.
  await signInAs('new-admin');
  expect(await status(asAuthor)).toBe(404);
});
