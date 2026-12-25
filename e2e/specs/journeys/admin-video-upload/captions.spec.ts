import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const file = (name: string, text: string) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(text),
});
const SRT = file('packing.srt', '1\n00:00:01,000 --> 00:00:02,000\nHello\n');

test('an author adds captions to an uploaded video, and removes them', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();
  await expect(courses.heading('Captions').first()).toBeVisible();
  await expect(courses.main.getByText('No captions yet')).toBeVisible();
  await expectSound(page);
  const add = async (chosen: typeof SRT) => {
    await courses.main.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('option', { name: 'German', exact: true }).click();
    await courses.main.locator('form input[type="file"]').setInputFiles(chosen);
    await courses.button('Add captions').click();
  };

  await test.step('a file that is wrong is refused, with the line', async () => {
    await add(file('packing.vtt', 'nothing'));
    await expect(courses.main.getByText(/^Line 1 of this file is not right/)).toBeVisible();
  });
  await test.step('a good one is listed', async () => {
    await add(SRT);
    await expect(courses.main.getByText('German added.')).toBeVisible();
    await expectSound(page);
  });
  await test.step('and is gone after a question', async () => {
    await courses.button('Remove: German').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(courses.main.getByText('No captions yet')).toBeVisible();
  });
});
