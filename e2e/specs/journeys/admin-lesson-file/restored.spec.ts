// A course with a file as a lesson is deleted and comes back, and its author can open the file.
import { expect, test } from '../../../fixtures/learner';
import { aPdfFile } from '../../../helpers/lesson-files-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { DeletedCoursesPage } from '../../../pages/deleted-courses-page';
import { LessonFilePage } from '../../../pages/lesson-file-page';
import { ModulesPage } from '../../../pages/modules-page';

const COURSES_API = `http://localhost:${MOCK_API_PORT}/courses`;
const TITLE = 'Ladder safety';

test.skip(noMockApi, 'signs in through the mock API');

test('a restored course has its file lesson, and the file still opens', async ({
  page,
  request,
  signInAs,
}, testInfo) => {
  const token = await signInAs('admin');
  const headers = { authorization: `Bearer ${token}` };
  const made = await request.post(COURSES_API, { headers, data: { title: TITLE } });
  const { id } = (await made.json()) as { id: string };
  const divided = await request.put(`${COURSES_API}/${id}/modules`, {
    headers,
    data: { revision: 0, modules: [{ title: 'Practice', items: [] }] },
  });
  expect(divided.ok(), 'mock API made the module').toBe(true);
  const modules = new ModulesPage(page);
  const { courses } = modules;

  await test.step('a PDF is one of its lessons', async () => {
    const upload = new LessonFilePage(page);
    await modules.open(id);
    await courses.startItem('Practice', 'File');
    await upload.choose(await aPdfFile(testInfo, 'Climbing.pdf'));
    await courses.dialogButton('Add file').click();
    await courses.dialogButton('Done').click();
    await modules.next.click();
    await courses.heading('Review and publish').waitFor();
  });

  await test.step('nothing of it is left to open once it is deleted', async () => {
    const gone = await request.delete(`${COURSES_API}/${id}`, { headers });
    expect(gone.ok(), 'mock API deleted the course').toBe(true);
    await modules.open(id);
    await expect(courses.heading('This course does not exist')).toBeVisible();
  });

  const deleted = new DeletedCoursesPage(page);
  await deleted.open();
  await deleted.restore(TITLE).click();
  await expect(deleted.said(`“${TITLE}” is back as a draft.`)).toBeVisible();
  await modules.open(id);
  await expect(modules.item('Climbing')).toContainText('PDF');
  await expectSound(page);
  const opened = page
    .context()
    .waitForEvent('request', (one) =>
      new URL(one.url()).pathname.startsWith('/admin-api/lesson-files/'),
    );
  await modules.choose(modules.itemMenu('Climbing'), 'Open the file');
  expect((await (await opened).response())?.status()).toBe(200);
});
