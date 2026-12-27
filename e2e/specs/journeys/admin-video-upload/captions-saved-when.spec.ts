import type { CaptionLanguage } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/learner';
import { captionElsewhere } from '../../../helpers/captions-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES, UPLOADED_VIDEO } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const OURS = {
  name: 'ours.srt',
  mimeType: 'text/plain',
  buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nOurs\n'),
};

test.skip(noMockApi, 'signs in through the mock API');

test('a file a colleague saved shows by its time, also after a change of another language', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  const elsewhere = (language: CaptionLanguage, text: string) =>
    captionElsewhere(request, token, { videoId: UPLOADED_VIDEO, language, text });
  const savedIn = (language: string) =>
    courses.main.getByRole('listitem').filter({ hasText: language }).getByRole('time');
  await elsewhere('en', 'An old one');
  await elsewhere('de', 'An old one');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();
  const before = await savedIn('English').innerText();
  expect(await savedIn('German').innerText()).not.toBe(before);

  await elsewhere('en', 'Theirs');
  const choosing = page.waitForEvent('filechooser');
  await courses.button('Replace: German').click();
  await (await choosing).setFiles(OURS);
  await expect(courses.main.getByText('German replaced.')).toBeVisible();
  await expect(savedIn('English')).not.toHaveText(before);
});

test('the rows fit every size, with a long language name too', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  for (const language of ['en', 'zh-Hant', 'pt-PT'] as const) {
    await captionElsewhere(request, token, { videoId: UPLOADED_VIDEO, language, text: 'Hello' });
  }
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();
  await atEverySize(page, async () => {
    await expect(courses.main.getByText(/^Saved/)).toHaveCount(3);
    await expect(courses.button('Replace: Chinese (traditional)')).toBeVisible();
  });
});
