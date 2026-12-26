import { expect, test } from '../../../fixtures/learner';
import { captionElsewhere } from '../../../helpers/captions-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES, UPLOADED_VIDEO } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const OURS = {
  name: 'ours.srt',
  mimeType: 'text/plain',
  buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nOurs\n'),
};

test.skip(noMockApi, 'signs in through the mock API');

test('captions a colleague added meanwhile are not replaced or removed unseen', async ({
  pageExpecting,
  signInAs,
  request,
}) => {
  const page = await pageExpecting([
    /HTTP 409: .*\/admin-api\/videos\/[^/]+\/captions\/de/,
    /status of 409/,
  ]);
  const courses = new CoursesPage(page);
  const told = (text: RegExp) => page.getByRole('alert').filter({ hasText: text });
  const token = await signInAs('author');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();
  await expect(courses.main.getByText('No captions yet')).toBeVisible();
  const elsewhere = (text: string) =>
    captionElsewhere(request, token, { videoId: UPLOADED_VIDEO, language: 'de', text });
  const remove = async () => {
    await courses.button('Remove: German').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  };

  await test.step('adding a language the list does not have yet', async () => {
    await courses.button(/^Language/).click();
    await page.getByRole('option', { name: 'German', exact: true }).click();
    await courses.main.locator('form input[type="file"]').setInputFiles(OURS);
    await elsewhere('Theirs');
    await courses.button('Add captions').click();
    await expect(told(/^Captions in German were added after/)).toBeInViewport();
    await expect(courses.button('Replace: German')).toBeVisible();
    await expectSound(page);
  });

  await test.step('removing what was replaced since', async () => {
    await elsewhere('Theirs, corrected');
    await remove();
    await expect(told(/so they were not removed/)).toBeInViewport();
  });

  await test.step('replacing what the list shows now', async () => {
    const choosing = page.waitForEvent('filechooser');
    await courses.button('Replace: German').click();
    await (await choosing).setFiles(OURS);
    await expect(courses.main.getByText('German replaced.')).toBeVisible();
    await remove();
    await expect(courses.main.getByText('No captions yet')).toBeVisible();
  });
});
