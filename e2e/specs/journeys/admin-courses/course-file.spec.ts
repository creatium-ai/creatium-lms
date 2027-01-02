import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { controlCourseFile } from '../../../helpers/course-file-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { aZip, SCORM } from '../../../helpers/zip-files';
import { FROM_FILE } from '../../../mock-api/course-file';
import { COURSES } from '../../../mock-api/courses-data';
import { CourseFilePage } from '../../../pages/course-file-page';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const DOWNLOAD = 'Download course';
const COURSE = 'Joining the team';
const more = (page: Page) => page.getByRole('button', { name: `More: ${COURSE}` });
const chooseDownload = async (page: Page) => {
  await more(page).click();
  await page.getByRole('menuitem', { name: DOWNLOAD }).click();
};
const FILE = ['course.json', 'pages/1.json'];
const DONE = 'The course is saved as a draft';
const answered = (status: number): RegExp[] => [
  new RegExp(String.raw`^HTTP ${status}: .*/admin-api/courses/from-file(?:/check|\?key=)`),
  new RegExp(`status of ${status}`),
];

test('a course is saved as a file, and the file makes a new draft', async ({
  page,
  signInAs,
  isMobile,
}, testInfo) => {
  const courses = new CoursesPage(page);
  const file = new CourseFilePage(page);
  await signInAs('author');

  const saved = await test.step('the page says what is in the file before it is made', async () => {
    await courses.openCourse(COURSES.divided);
    await courses.openTab('Details');
    if (isMobile) {
      await expectTouchTarget(more(page), 'More');
    }
    await more(page).press('Enter');
    await page.getByRole('menuitem', { name: DOWNLOAD }).press('Enter');
    const dialog = page.getByRole('alertdialog', { name: `Download “${COURSE}”?` });
    await expect(dialog.getByText(/up to 512 MB/)).toBeVisible();
    await expect(dialog.getByText(/key or a password in it, so has the file/)).toBeVisible();
    await expectSound(page);
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Download', exact: true }).click();
    return download;
  });
  expect(saved.suggestedFilename()).toBe(`${COURSE}.zip`);
  await expect(courses.main.getByText(/Your browser saves the file/)).toBeVisible();

  await test.step('the file goes in from the first step of a new course', async () => {
    await file.openFromNewCourse();
    await expect(page).toHaveTitle('Course from a file · Your LMS admin');
    await expectSound(page);
    const kept = testInfo.outputPath(saved.suggestedFilename());
    await saved.saveAs(kept);
    await file.choose(kept);
    await expect(file.heading('The file is good')).toBeFocused();
    await expect(file.main.getByText('1 module, 1 lesson')).toBeVisible();
    await expect(file.main.getByText(FROM_FILE.firstLesson)).toBeVisible();
    await expectSound(page);
    await file.make();
    await expect(file.heading(DONE)).toBeFocused();
    await expect(file.main.getByText('1 module, 1 lesson')).toBeVisible();
    await expectSound(page);
    await file.main.getByRole('link', { name: 'Go to the course' }).click();
    await expect(courses.heading(FROM_FILE.title)).toBeVisible();
    const lesson = courses.main.getByRole('link', { name: FROM_FILE.firstLesson });
    await expect(lesson).toBeVisible();
  });
});

test('says why a course cannot be one file', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  await controlCourseFile(request, token, { refuse: { code: 'payload_too_large' } });
  await courses.openCourse(COURSES.divided);
  await courses.openTab('Details');
  await chooseDownload(page);
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  await expect(courses.main.getByText(/too large for one file/)).toBeVisible();
  // Said once: the address is that of the course again.
  await expect(page).toHaveURL(new RegExp(`/admin/courses/${COURSES.divided}$`));
  await expectSound(page);
});

test('names what is wrong with a file, and takes the next one', async ({
  pageExpecting,
  signInAs,
  request,
}, testInfo) => {
  const page = await pageExpecting(answered(422));
  const file = new CourseFilePage(page);
  const token = await signInAs('author');
  await controlCourseFile(request, token, {
    refuse: { code: 'package_refused', problems: ['pages/1.json'] },
    toolsLeftOut: [{ module: 'Practice', title: 'Ask the tool' }],
  });
  await file.open();
  await file.choose(await aZip(testInfo, 'safety.zip', SCORM));
  await expect(file.main.getByText(/It is a SCORM or cmi5 package/)).toBeVisible();
  await file.choose(await aZip(testInfo, 'fire.zip', FILE));
  await expect(file.main.getByText(/What is wrong is in pages\/1\.json\./)).toBeVisible();
  await expect(file.main.getByText(/must never reach the page/)).toHaveCount(0);
  await controlCourseFile(request, token, { refuse: null });
  await file.choose(await aZip(testInfo, 'fire.zip', FILE));
  await expect(file.main.getByText(/will not be in the draft/)).toBeVisible();
  await file.make();
  await expect(file.heading(DONE)).toBeFocused();
  await expect(file.main.getByText('Ask the tool, in Practice')).toBeVisible();
});

test('a file sent again after a lost answer makes no second course', async ({
  pageExpecting,
  signInAs,
  request,
}, testInfo) => {
  const page = await pageExpecting(answered(500));
  const courses = new CoursesPage(page);
  const file = new CourseFilePage(page);
  const token = await signInAs('author');
  await controlCourseFile(request, token, { loseAnswer: true });
  await file.open();
  const zip = await aZip(testInfo, 'fire.zip', FILE);
  await file.choose(zip);
  await file.make();
  await expect(file.heading(/^It is not clear whether fire\.zip was added/)).toBeFocused();
  await expect(file.main.getByText(/you do not get the course twice/)).toBeVisible();
  await expectSound(page);
  await file.choose(zip);
  await file.make();
  await expect(file.heading(DONE)).toBeFocused();
  await courses.open();
  await expect(courses.main.getByRole('link', { name: FROM_FILE.title })).toHaveCount(1);
});

test('says that the course a file made was deleted, and makes a new one from it', async ({
  pageExpecting,
  signInAs,
  request,
}, testInfo) => {
  const page = await pageExpecting(answered(409));
  const file = new CourseFilePage(page);
  const token = await signInAs('author');
  await controlCourseFile(request, token, {
    refuse: { code: 'conflict', problems: ['query.key'] },
  });
  await file.open();
  const zip = await aZip(testInfo, 'fire.zip', FILE);
  await file.choose(zip);
  await file.make();
  await expect(file.main.getByText(/has been deleted since/)).toBeVisible();
  await expect(file.main.getByText(/query\.key/)).toHaveCount(0);
  await expectSound(page);
  await controlCourseFile(request, token, { refuse: null });
  await file.choose(zip);
  await file.make();
  await expect(file.heading(DONE)).toBeFocused();
});

test('both pages fit every size', async ({ page, signInAs, request, isMobile }, testInfo) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(480_000);
  const courses = new CoursesPage(page);
  const file = new CourseFilePage(page);
  const token = await signInAs('author');
  await courses.openCourse(COURSES.divided);
  await courses.openTab('Details');
  await atEverySize(page, () => expect(more(page)).toBeVisible());
  await chooseDownload(page);
  const confirm = page.getByRole('button', { name: 'Download', exact: true });
  await atEverySize(page, () => expect(confirm).toBeInViewport({ ratio: 1 }));
  await file.open();
  await atEverySize(page, () => expect(file.button('Choose a file')).toBeVisible());
  const toolsLeftOut = [{ module: 'Practice', title: 'Ask the tool' }];
  await controlCourseFile(request, token, { hold: true, toolsLeftOut });
  await file.choose(await aZip(testInfo, 'fire.zip', FILE));
  await atEverySize(page, () => expect(file.button('Make a draft')).toBeVisible());
  await file.make();
  await atEverySize(page, () => expect(file.heading('Making the course')).toBeVisible());
  await controlCourseFile(request, token, { hold: false });
  await expect(file.heading(DONE)).toBeVisible();
  await atEverySize(page, () => expect(file.heading(DONE)).toBeVisible());
});
