import { expect, test } from '../../../fixtures/learner';
import { controlCourses, coursesNamed } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { controlUploads, partsSeen } from '../../../helpers/uploads-api';
import { aFile } from '../../../helpers/video-files';
import { COURSES } from '../../../mock-api/courses-data';
import { VideoLessonPage } from '../../../pages/video-lesson-page';

// Stopping an upload takes back the parts on their way.
const STOPPED = /request failed: .*\/admin-api\/\S*video-uploads\S* \(net::ERR_ABORTED\)/;

test.skip(noMockApi, 'signs in through the mock API');

test('a look for open uploads that fails starts nothing, and can be tried again', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting([/request failed: .*video-uploads/, /ERR_FAILED/]);
  const video = new VideoLessonPage(page);
  const token = await signInAs('author');
  await video.modules.open(COURSES.divided);
  await video.startUpload('Practice');
  const open = /\/courses\/[^/]+\/video-uploads$/;
  await page.route(open, (route) => route.abort());
  await video.choose(await aFile(testInfo, 'Lifting a box.mp4'));
  await expect(video.dialog.getByText(/The LMS could not be reached/)).toBeVisible();
  await expectSound(page);
  await expectTouchTarget(video.button('Try again'), 'Try again');
  expect(await partsSeen(request, token)).toEqual([]);
  await page.unroute(open);
  await video.button('Try again').click();
  await expect(video.done).toBeVisible();
});

test('an upload that goes on can be thrown away, and leaves the list', async ({
  context,
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const token = await signInAs('author');
  const file = await aFile(testInfo, 'Lifting a box.mp4');
  await controlUploads(request, token, { op: 'hold', after: 2 });
  const tab = await pageExpecting([STOPPED]);
  const first = new VideoLessonPage(tab);
  await first.modules.open(COURSES.divided);
  await first.startUpload('Practice');
  await first.choose(file);
  await expect.poll(async () => (await partsSeen(request, token)).length).toBe(2);
  await tab.close();

  const video = new VideoLessonPage(await context.newPage());
  await video.modules.open(COURSES.divided);
  await video.otherTabsEnded();
  await video.open('Carry on', 'Lifting a box.mp4').click();
  await video.choose(file);
  await expect(video.bar).toBeVisible();
  await video.button('Cancel upload').click();
  await video.answer('Cancel upload');
  await expect(video.dialog).toHaveCount(0);
  await expect(video.notFinished).toHaveCount(0);
});

test('a module that is removed meanwhile ends the upload, which says so', async ({
  context,
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting([/HTTP 404: .*video-uploads/, /status of 404/]);
  const video = new VideoLessonPage(page);
  const token = await signInAs('author');
  await controlUploads(request, token, { op: 'hold', after: 2 });
  await video.modules.open(COURSES.divided);
  await video.startUpload('Practice');
  await video.choose(await aFile(testInfo, 'Lifting a box.mp4'));
  await expect.poll(async () => (await partsSeen(request, token)).length).toBe(2);

  const other = new VideoLessonPage(await context.newPage());
  await other.modules.open(COURSES.divided);
  await other.modules.choose(other.modules.moduleMenu(2, 'Practice'), 'Remove');
  await other.answer('Remove');
  await other.modules.next.click();
  await expect(other.modules.courses.heading('Review and publish')).toBeVisible();

  await controlUploads(request, token, { op: 'hold', after: null });
  await expect(video.dialog.getByText(/This upload has ended/)).toBeVisible();
  await expectSound(page);
  await video.modules.open(COURSES.divided);
  await expect(video.modules.moduleRow(2)).toHaveCount(0);
  await expect(video.notFinished).toHaveCount(0);
});

test('a draft that someone deleted is saved again, without the video that went with it', async ({
  page,
  request,
  signInAs,
}, testInfo) => {
  const video = new VideoLessonPage(page);
  const { modules } = video;
  const { courses } = modules;
  const token = await signInAs('author');
  await courses.open('/admin/courses/new');
  await courses.field('Course name').fill('Working up high');
  await courses.button('Next: add content').click();
  await courses.button(/^Video/).click();
  await video.button('Upload').click();
  await video.choose(await aFile(testInfo, 'Climbing.mp4'));
  // The draft is made and saved before the file is sent.
  await expect(video.done).toBeVisible({ timeout: 20_000 });
  await video.close();
  const [made] = await coursesNamed(request, token, 'Working up high');
  await controlCourses(request, token, { op: 'delete', id: made.id });

  await courses.toPreview('Working up high');
  await courses.button(/^Save/).click();
  await expect(courses.main.getByRole('alert')).toContainText(
    'Upload again: \u201cClimbing\u201d.',
  );
  await expectSound(page);
  await courses.button(/^Save/).click();
  await expect(courses.heading('Working up high')).toBeVisible();
  expect(await coursesNamed(request, token, 'Working up high')).toHaveLength(1);
});
