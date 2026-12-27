// A course with a video that is a lesson, and one that is not all sent, is deleted and comes back.
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { controlUploads, partsSeen } from '../../../helpers/uploads-api';
import { aFile } from '../../../helpers/video-files';
import { DeletedCoursesPage } from '../../../pages/deleted-courses-page';
import { VideoLessonPage } from '../../../pages/video-lesson-page';

const STOPPED = /request failed: .*\/admin-api\/\S*video-uploads\S* \(net::ERR_ABORTED\)/;
const COURSES_API = `http://localhost:${MOCK_API_PORT}/courses`;
const TITLE = 'Ladder safety';

test.skip(noMockApi, 'signs in through the mock API');

test('a restored course has its video lesson, and not the upload that was not finished', async ({
  context,
  pageExpecting,
  request,
  signInAs,
}, testInfo) => {
  const token = await signInAs('admin');
  const headers = { authorization: `Bearer ${token}` };
  const made = await request.post(COURSES_API, { headers, data: { title: TITLE } });
  const course = `${COURSES_API}/${((await made.json()) as { id: string }).id}`;
  const divided = await request.put(`${course}/modules`, {
    headers,
    data: { revision: 0, modules: [{ title: 'Practice', items: [] }] },
  });
  expect(divided.ok(), 'mock API made the module').toBe(true);
  const id = course.slice(COURSES_API.length + 1);

  await test.step('one video is a lesson, and another stops halfway', async () => {
    const tab = await pageExpecting([STOPPED]);
    const video = new VideoLessonPage(tab);
    await video.modules.open(id);
    await video.startUpload('Practice');
    await video.choose(await aFile(testInfo, 'Climbing.mp4'));
    await expect(video.done).toBeVisible();
    await video.close();
    const sent = (await partsSeen(request, token)).length;
    await controlUploads(request, token, { op: 'hold', after: 2 });
    await video.startUpload('Practice');
    await video.choose(await aFile(testInfo, 'Carrying.mp4'));
    await expect.poll(async () => (await partsSeen(request, token)).length).toBe(sent + 2);
    await tab.close();
  });

  const page = await context.newPage();
  const video = new VideoLessonPage(page);
  await video.modules.open(id);
  await expect(video.notFinished).toContainText('Carrying.mp4');

  await test.step('nothing of it is left to change once it is deleted', async () => {
    const gone = await request.delete(course, { headers });
    expect(gone.ok(), 'mock API deleted the course').toBe(true);
    await page.reload();
    await expect(video.modules.courses.heading('This course does not exist')).toBeVisible();
    await expect(video.notFinished).toHaveCount(0);
  });

  const deleted = new DeletedCoursesPage(page);
  await deleted.open();
  await deleted.restore(TITLE).click();
  await expect(deleted.said(`“${TITLE}” is back as a draft.`)).toBeVisible();
  await video.modules.open(id);
  await expect(video.modules.item('Climbing')).toContainText('Uploaded video');
  await expect(video.notFinished).toHaveCount(0);
  await expectSound(page);
});
