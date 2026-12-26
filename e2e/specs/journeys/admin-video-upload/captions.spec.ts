import { expect, test } from '../../../fixtures/learner';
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
  pageExpecting,
  signInAs,
}) => {
  const page = await pageExpecting([
    /HTTP 400: .*\/admin-api\/videos\/[^/]+\/captions\/de/,
    /status of 400/,
  ]);
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();
  await expect(courses.heading('Captions').first()).toBeVisible();
  await expect(courses.main.getByText('No captions yet')).toBeVisible();
  await expectSound(page);
  const add = async (chosen: typeof SRT) => {
    await courses.button(/^Language/).click();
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
  await test.step('Back keeps the new list', async () => {
    const course = '/admin/courses/' + COURSES.uploaded;
    await courses.main
      .locator('a[href="' + course + '"]')
      .first()
      .click();
    await expect(page).toHaveURL((url) => url.pathname === course);
    await page.goBack();
    await expect(courses.button('Remove: German')).toBeVisible();
  });
  await test.step('and is gone after a question', async () => {
    await courses.button('Remove: German').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(courses.main.getByText('No captions yet')).toBeVisible();
  });
});

test('the result of replacing the last file comes into view', async ({
  pageExpecting,
  signInAs,
}) => {
  const page = await pageExpecting([
    /HTTP 400: .*\/admin-api\/videos\/[^/]+\/captions\//,
    /status of 400/,
  ]);
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();
  for (const name of ['German', 'English', 'French']) {
    await courses.button(/^Language/).click();
    await page.getByRole('option', { name, exact: true }).click();
    await courses.main.locator('form input[type="file"]').setInputFiles(SRT);
    await courses.button('Add captions').click();
    await expect(courses.main.getByText(name + ' added.')).toBeVisible();
  }
  const last = courses.main.getByRole('button', { name: /^Replace: / }).last();
  await last.scrollIntoViewIfNeeded();
  const choosing = page.waitForEvent('filechooser');
  await last.click();
  await (await choosing).setFiles(file('bad.vtt', 'nothing'));
  await expect(courses.main.getByText(/^Line 1 of this file is not right/)).toBeInViewport();
});

test('captions added with the answer lost are shown as the video has them', async ({
  pageExpecting,
  signInAs,
}) => {
  const page = await pageExpecting([/Failed to load resource/, /captions\/de/]);
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.uploaded);
  await courses.link('Captions').click();
  await expect(courses.main.getByText('No captions yet')).toBeVisible();
  // The captions arrive and are kept, and the browser never hears of it.
  await page.route('**/admin-api/videos/*/captions/de*', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await courses.button(/^Language/).click();
  await page.getByRole('option', { name: 'German', exact: true }).click();
  await courses.main.locator('form input[type="file"]').setInputFiles(SRT);
  await courses.button('Add captions').click();

  await expect(courses.main.getByText(/^German is in the list/)).toBeVisible();
  await expect(courses.button('Remove: German')).toBeVisible();
  await expectSound(page);
});
