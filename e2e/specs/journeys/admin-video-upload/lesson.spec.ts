import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { controlUploads, partsSeen } from '../../../helpers/uploads-api';
import { aFile, PARTS } from '../../../helpers/video-files';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { VideoLessonPage } from '../../../pages/video-lesson-page';
import { VideoUploadPage } from '../../../pages/video-upload-page';

const EVERY_PART = Array.from({ length: PARTS }, (_unused, index) => index + 1);
// Stopping an upload takes back the parts on their way.
const STOPPED = /request failed: .*\/admin-api\/\S*video-uploads\S* \(net::ERR_ABORTED\)/;
// The page reads itself again after a change, which opening it anew cuts off.
const READ_AGAIN = /request failed: .*\/content\?_rsc=\S* \(net::ERR_ABORTED\)/;
const START_AGAIN = 'People in the middle start again. People who finished stay finished.';

test.skip(noMockApi, 'signs in through the mock API');

test('an author uploads a video into the second module, and it is a lesson there', async ({
  isMobile,
  page,
  request,
  signInAs,
}, testInfo) => {
  const video = new VideoLessonPage(page);
  const { modules } = video;
  const token = await signInAs('author');
  await modules.open(COURSES.divided);

  await test.step('a video is a link, an embed code or a file', async () => {
    await video.startUpload('Practice');
    await expectSound(page);
    for (const way of isMobile ? ['Link', 'Embed code', 'Upload', 'Choose a file'] : []) {
      await expectTouchTarget(video.button(way), way);
    }
  });
  await test.step('it says how far it is, and ends in the module', async () => {
    await controlUploads(request, token, { op: 'hold', after: 3 });
    await video.choose(await aFile(testInfo, 'Lifting a box.mp4'));
    await expect(video.bar).toBeVisible();
    await expect.poll(() => video.bar.getAttribute('aria-valuenow')).not.toBe('0');
    await expectSound(page);
    for (const name of isMobile ? ['Pause', 'Cancel upload'] : []) {
      await expectTouchTarget(video.button(name), name);
    }
    await controlUploads(request, token, { op: 'hold', after: null });
    await expect(video.done).toBeVisible();
    await expect(video.dialog.getByText('Lifting a box.mp4')).toBeVisible();
    await expectSound(page);
  });
  await test.step('its row says what it is', async () => {
    await video.close();
    await expect(modules.itemMenu('Lifting a box')).toBeFocused();
    await expect(modules.moduleRow(2)).toContainText('Lifting a box');
    await expect(modules.item('Lifting a box')).toContainText('Uploaded video');
    await expectSound(page);
  });
  await test.step('and it is there after a reload', async () => {
    await modules.open(COURSES.divided);
    await expect(modules.moduleRow(2)).toContainText('Lifting a box');
    await expect(video.notFinished).toHaveCount(0);
  });
  await test.step('its form asks for no address', async () => {
    await modules.choose(modules.itemMenu('Lifting a box'), 'Change');
    await expect(video.dialog.getByRole('textbox', { name: /Link|Address/ })).toHaveCount(0);
    await video.dialog.getByRole('textbox', { name: /watched/ }).fill('75');
    await expectSound(page);
    await video.button('Save').click();
    await expect(modules.item('Lifting a box')).toContainText('Uploaded video');
  });
  await test.step('and the share that has to be watched is kept, with the file', async () => {
    await modules.next.click();
    await expect(modules.courses.heading('Review and publish')).toBeVisible();
    await modules.open(COURSES.divided);
    await expect(modules.item('Lifting a box')).toContainText('Uploaded video');
    await modules.choose(modules.itemMenu('Lifting a box'), 'Change');
    await expect(video.dialog.getByRole('textbox', { name: /watched/ })).toHaveValue('75');
  });
});

test('an upload that was cut off carries on after a reload, in its own module', async ({
  context,
  isMobile,
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const token = await signInAs('author');
  const file = await aFile(testInfo, 'Lifting a box.mp4');
  await controlUploads(request, token, { op: 'hold', after: 4 });

  await test.step('the tab is closed with parts on their way', async () => {
    const page = await pageExpecting([STOPPED]);
    const video = new VideoLessonPage(page);
    await video.modules.open(COURSES.divided);
    await video.startUpload('Practice');
    await video.choose(file);
    await expect.poll(async () => (await partsSeen(request, token)).length).toBe(4);
    await page.close();
  });

  await test.step('the content of the course lists it with its module', async () => {
    const page = await context.newPage();
    const video = new VideoLessonPage(page);
    await video.modules.open(COURSES.divided);
    await expect(video.notFinished).toContainText('Lifting a box.mp4');
    await expect(video.notFinished).toContainText('New lesson in Module 2: Practice');
    await expect(video.notFinished).toContainText('40% sent');
    for (const entry of isMobile ? ['Carry on', 'Cancel upload'] : []) {
      await expectTouchTarget(video.open(entry, 'Lifting a box.mp4'), entry);
    }
    await expectSound(page);
    // The parts that were on their way ended with the tab, on the web server too.
    await page.waitForTimeout(500);
    await controlUploads(request, token, { op: 'hold', after: null });
    await page.waitForTimeout(500);
    await video.open('Carry on', 'Lifting a box.mp4').click();
    await video.choose(await aFile(testInfo, 'Another.mp4'));
    await expect(video.dialog.getByText(/This is not the same file/)).toBeVisible();
    await expectSound(page);
    await video.choose(file);
    await expect(video.done).toBeVisible();
    await video.close();
    await expect(video.modules.moduleRow(2)).toContainText('Lifting a box');
    await expect(video.notFinished).toHaveCount(0);
  });
  const sent = (await partsSeen(request, token)).map(({ part }) => part);
  expect(sent.sort((a, b) => a - b)).toEqual(EVERY_PART);
});

test('an unfinished upload is thrown away after a question', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting([STOPPED, READ_AGAIN]);
  const video = new VideoLessonPage(page);
  const token = await signInAs('author');
  await controlUploads(request, token, { op: 'hold', after: 2 });
  await video.modules.open(COURSES.divided);
  await video.startUpload('Practice');
  await video.choose(await aFile(testInfo, 'Lifting a box.mp4'));
  await expect.poll(async () => (await partsSeen(request, token)).length).toBe(2);

  await test.step('closing the dialog asks first, and leaves it in the list', async () => {
    await page.keyboard.press('Escape');
    await expectSound(page);
    await page.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(video.notFinished).toContainText('Lifting a box.mp4');
  });
  await test.step('it can be canceled there', async () => {
    await controlUploads(request, token, { op: 'hold', after: null });
    await video.open('Cancel upload', 'Lifting a box.mp4').click();
    await expectSound(page);
    await video.answer('Cancel upload');
    await expect(video.notFinished).toHaveCount(0);
    await video.modules.open(COURSES.divided);
    await expect(video.notFinished).toHaveCount(0);
  });
});

test("a lesson from the library gets another video, and the library's own stays", async ({
  page,
  signInAs,
}, testInfo) => {
  const video = new VideoLessonPage(page);
  const { modules } = video;
  await signInAs('author');
  await modules.open(COURSES.divided);

  await test.step('the library offers the uploaded video', async () => {
    await modules.addFromLibrary('Warehouse safety', 'Practice');
    await expect(modules.item('Warehouse safety')).toContainText('Uploaded video');
    await expectSound(page);
    await modules.next.click();
    await expect(modules.courses.heading('Review and publish')).toBeVisible();
    await modules.open(COURSES.divided);
  });
  await test.step('replacing it says what that does to people', async () => {
    await modules.choose(modules.itemMenu('Warehouse safety'), 'Replace the video');
    await expect(video.dialog).toContainText(START_AGAIN);
    await expectSound(page);
    await video.choose(await aFile(testInfo, 'warehouse-2027.mp4'));
    await expect(video.done).toBeVisible();
    await expect(video.dialog.getByText('warehouse-2027.mp4')).toBeVisible();
    await expectSound(page);
    await video.close();
    await expect(modules.item('Warehouse safety')).toContainText('Uploaded video');
  });
  await test.step('the one in the library plays what it did', async () => {
    const own = new VideoUploadPage(page);
    await own.courses.openCourse(COURSES.uploaded);
    await expect(own.courses.main.getByText('warehouse-safety.mp4')).toBeVisible();
  });
});

test('a new module is saved before a video goes into it', async ({
  pageExpecting,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting([READ_AGAIN]);
  const video = new VideoLessonPage(page);
  const { modules } = video;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await modules.courses.button('New module').click();
  await modules.name(3).fill('On the ladder');
  await video.startUpload('On the ladder');
  await video.choose(await aFile(testInfo, 'Climbing.mp4'));
  await expect(video.done).toBeVisible();
  await video.close();
  await modules.open(COURSES.divided);
  await expect(modules.name(1)).toHaveValue(DIVIDED.basics);
  await expect(modules.name(3)).toHaveValue('On the ladder');
  await expect(modules.moduleRow(3)).toContainText('Climbing');
});

test('the dialog fits every size', async ({ page, request, signInAs }, testInfo) => {
  test.slow();
  const video = new VideoLessonPage(page);
  const token = await signInAs('author');
  await controlUploads(request, token, { op: 'hold', after: 3 });
  await video.modules.open(COURSES.divided);
  await video.startUpload('Practice');
  await atEverySize(page, async () => {
    await expect(video.button('Choose a file')).toBeVisible();
    await expect.poll(() => video.waysFit(), 'the three ways fit beside each other').toBe(true);
  });
  await video.choose(await aFile(testInfo, `${'A long name for a video '.repeat(5)}.mp4`));
  await atEverySize(page, () => expect(video.bar).toBeVisible());
  await controlUploads(request, token, { op: 'hold', after: null });
  await expect(video.done).toBeVisible();
});
