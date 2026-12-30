import { expect, test } from '../../../fixtures/learner';
import { publishElsewhere, unpublishElsewhere } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { controlUploads, partsSeen } from '../../../helpers/uploads-api';
import { aFile, PARTS } from '../../../helpers/video-files';
import { COURSES } from '../../../mock-api/courses-data';
import { VideoLessonPage } from '../../../pages/video-lesson-page';

const REFUSED = [/HTTP 409: .*\/admin-api\/video-uploads\/\S+\/complete/, /status of 409/];

test.skip(noMockApi, 'signs in through the mock API');

test('a lesson for a draft that someone else published goes in at a second press', async ({
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const page = await pageExpecting(REFUSED);
  const video = new VideoLessonPage(page);
  const token = await signInAs('author');
  await unpublishElsewhere(request, token, COURSES.divided);
  await controlUploads(request, token, { op: 'hold', after: 3 });
  await video.modules.open(COURSES.divided);
  await video.startUpload('Practice');
  await video.choose(await aFile(testInfo, 'Lifting a box.mp4'));
  await expect(video.bar).toBeVisible();
  await publishElsewhere(request, token, COURSES.divided);
  await controlUploads(request, token, { op: 'hold', after: null });

  await expect(video.waiting).toBeFocused();
  await expect(video.dialog).toContainText('This course was published during the upload.');
  await expect(video.dialog).toContainText('learners get the file as soon as it is added');
  await expect(video.button('Add the video')).toBeInViewport({ ratio: 1 });
  await expect(video.button('Cancel upload')).toBeInViewport({ ratio: 1 });
  await expectSound(page);

  await video.button('Add the video').click();
  await expect(video.done).toBeVisible();
  expect(await partsSeen(request, token)).toHaveLength(PARTS);
  await video.close();
  await expect(video.modules.moduleRow(2)).toContainText('Lifting a box');
});
