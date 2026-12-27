import type { APIRequestContext, TestInfo } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectClearOfTabs } from '../../../helpers/clear-of-tabs';
import { publishElsewhere } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { controlUploads, partsSeen } from '../../../helpers/uploads-api';
import { aFile, PARTS } from '../../../helpers/video-files';
import { COURSES } from '../../../mock-api/courses-data';
import { VideoUploadPage } from '../../../pages/video-upload-page';

const REFUSED = [/HTTP 409: .*\/admin-api\/video-uploads\/\S+\/complete/, /status of 409/];
const LIVE = 'This course is published, so learners get the new video as soon as it is ready.';

test.skip(noMockApi, 'signs in through the mock API');

/** Sends a video to a draft, which someone else publishes before all of it is there. */
async function sendMeanwhile(
  upload: VideoUploadPage,
  request: APIRequestContext,
  token: string,
  testInfo: TestInfo,
): Promise<string> {
  const file = await aFile(testInfo, 'renewal.mp4');
  await controlUploads(request, token, { op: 'hold', after: 3 });
  await upload.open(COURSES.draft);
  await upload.choose(file);
  await expect(upload.bar).toBeVisible();
  await publishElsewhere(request, token, COURSES.draft);
  await controlUploads(request, token, { op: 'hold', after: null });
  await expect(upload.waiting).toBeVisible();
  return file;
}

test('a video for a draft that someone else published goes in at a second press', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting(REFUSED);
  const upload = new VideoUploadPage(page);
  const token = await signInAs('author');
  await sendMeanwhile(upload, request, token, testInfo);

  await expect(upload.waiting).toBeFocused();
  await expect(upload.text(/^Someone else published this course in the meantime\./)).toBeVisible();
  await expect(upload.text(LIVE)).toBeVisible();
  await expect(upload.openUploads).toHaveCount(0);
  await expectClearOfTabs(upload.button('Add the video'));
  await expectSound(page);

  await upload.button('Add the video').click();
  await expect(upload.done).toBeVisible();
  expect(await partsSeen(request, token)).toHaveLength(PARTS);
});

test('the video is kept when the page is opened anew before the second press', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting(REFUSED);
  const upload = new VideoUploadPage(page);
  const token = await signInAs('author');
  const file = await sendMeanwhile(upload, request, token, testInfo);

  await page.reload();
  await expect(upload.text(LIVE)).toBeVisible();
  await expect(upload.openUploads.getByText(/100% sent/)).toBeVisible();
  await upload.choose(file);
  await expect(upload.done).toBeVisible();
  expect(await partsSeen(request, token)).toHaveLength(PARTS);
});
