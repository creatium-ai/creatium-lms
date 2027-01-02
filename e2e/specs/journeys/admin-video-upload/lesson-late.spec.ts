// What another browser, or an LMS that stopped halfway, did to an upload in the meantime.
import type { APIRequestContext, BrowserContext, TestInfo } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { controlUploads, partsSeen } from '../../../helpers/uploads-api';
import { aFile } from '../../../helpers/video-files';
import { COURSES } from '../../../mock-api/courses-data';
import type { UploadsControl } from '../../../mock-api/video-uploads';
import { VideoLessonPage } from '../../../pages/video-lesson-page';

const STOPPED = /request failed: .*\/admin-api\/\S*video-uploads\S* \(net::ERR_ABORTED\)/;
const GONE = [/HTTP 404: .*video-uploads/, /status of 404/];
const FILE = 'Lifting a box.mp4';

test.skip(noMockApi, 'signs in through the mock API');

interface Start {
  context: BrowserContext;
  pageExpecting: (allowed: RegExp[]) => ReturnType<BrowserContext['newPage']>;
  request: APIRequestContext;
  signInAs: (persona: 'author') => Promise<string>;
}

/** Sends two parts of a video for the second module, and leaves. */
async function leftOpen(start: Start, testInfo: TestInfo) {
  const { context, pageExpecting, request, signInAs } = start;
  const token = await signInAs('author');
  const file = await aFile(testInfo, FILE);
  const control = (command: UploadsControl) => controlUploads(request, token, command);
  await control({ op: 'hold', after: 2 });
  const tab = await pageExpecting([STOPPED, ...GONE]);
  const first = new VideoLessonPage(tab);
  await first.modules.open(COURSES.divided);
  await first.startUpload('Practice');
  await first.choose(file);
  await expect.poll(async () => (await partsSeen(request, token)).length).toBe(2);
  await tab.close();
  const page = await context.newPage();
  return { page, video: new VideoLessonPage(page), token, file, control };
}

test('an upload whose check stopped halfway can go on from any browser', async ({
  context,
  isMobile,
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const start = { context, pageExpecting, request, signInAs };
  const { page, video, token, file, control } = await leftOpen(start, testInfo);
  await control({ op: 'stall' });
  await page.addInitScript(() => window.localStorage.clear());
  await video.modules.open(COURSES.divided);
  await expect(video.notFinished).toContainText('Being checked');
  await expect(video.open('Cancel upload', FILE)).toBeVisible();
  if (isMobile) {
    await expectTouchTarget(video.open('Carry on', FILE), 'Carry on');
  }
  await expectSound(page);
  await video.otherTabsEnded();
  await video.open('Carry on', FILE).click();
  await video.choose(file);
  await expect(video.done).toBeVisible();
  await video.close();
  await expect(video.modules.moduleRow(2)).toContainText('Lifting a box');
  expect(await partsSeen(request, token)).toHaveLength(2);
});

test('canceling an upload that is a lesson by now says so, and keeps the lesson', async ({
  context,
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const start = { context, pageExpecting, request, signInAs };
  const { page, video, control } = await leftOpen(start, testInfo);
  await video.modules.open(COURSES.divided);
  await video.open('Cancel upload', FILE).click();
  await control({ op: 'finish' });
  await video.answer('Cancel upload');
  await expect(page.getByText(/This video is in the course already/)).toBeVisible();
  await expect(page.getByText('Upload canceled.')).toHaveCount(0);
  await expect(video.notFinished).toHaveCount(0);
  await expectSound(page);
  await video.modules.open(COURSES.divided);
  await expect(video.modules.moduleRow(2)).toContainText('Lifting a box');
});

test('a video that was replaced again meanwhile keeps the newer file', async ({
  context,
  pageExpecting,
  signInAs,
}, testInfo) => {
  await signInAs('author');
  const page = await pageExpecting([STOPPED, /HTTP 409: .*video-uploads/, /status of 409/]);
  const video = new VideoLessonPage(page);
  const { modules } = video;
  await modules.open(COURSES.divided);
  await modules.addFromLibrary('Warehouse safety', 'Practice');
  await modules.next.click();
  await expect(modules.courses.heading('Review and publish')).toBeVisible();
  const replace = async (on: VideoLessonPage, name: string) => {
    await on.modules.open(COURSES.divided);
    await on.modules.choose(on.modules.itemMenu('Warehouse safety'), 'Replace the video');
    await on.choose(await aFile(testInfo, name));
  };

  // Every part is there, and only the check is still to come.
  await page.route(/\/complete(\?|$)/, async (route) => {
    const other = new VideoLessonPage(await context.newPage());
    await replace(other, 'newer.mp4');
    await expect(other.done).toBeVisible();
    await route.continue();
  });
  await replace(video, 'older.mp4');
  await expect(video.dialog.getByText(/This lesson was changed after the upload/)).toBeVisible({
    timeout: 20_000,
  });
  await expectSound(page);
  await video.button('Cancel').click();
  await expect(video.dialog).toHaveCount(0);
  await expect(video.notFinished).toHaveCount(0);
  await expect(modules.item('Warehouse safety')).toContainText('Uploaded video');
});

test('the question whether to cancel goes away once the video is in the course', async ({
  page,
  request,
  signInAs,
}, testInfo) => {
  const video = new VideoLessonPage(page);
  const token = await signInAs('author');
  await controlUploads(request, token, { op: 'hold', after: 2 });
  await video.modules.open(COURSES.divided);
  await video.startUpload('Practice');
  await video.choose(await aFile(testInfo, FILE));
  await video.button('Cancel upload').click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await controlUploads(request, token, { op: 'hold', after: null });
  await expect(video.done).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(video.done).toBeFocused();
});
