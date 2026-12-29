import { type Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { arrive, loseNext } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CoursesPage, COURSES_PATH } from '../../../pages/courses-page';
import { VideoUploadPage } from '../../../pages/video-upload-page';

test.skip(noMockApi, 'signs in through the mock API');

const FIRST = 'Price talk, first words';
const LATER = 'Price talk, second words';
const SAVE = /^Save (as )?draft$/;
// The course's own page; it takes "added" out of its address once it has said so.
const ITS_PAGE = /\/admin\/courses\/[0-9a-f-]{36}(\?added=1)?$/;

/** The new-course steps, on the last one, with a name typed and a page in the course. */
async function named(page: Page, name: string): Promise<CoursesPage> {
  const courses = new CoursesPage(page);
  await courses.open(`${COURSES_PATH}/new`);
  await courses.field('Course name').fill(name);
  await courses.button('Next: add content').click();
  await courses.addPage('https://learn.example.org/price-talk');
  await courses.toPreview(name);
  return courses;
}

async function rename(courses: CoursesPage, name: string): Promise<void> {
  await courses.button('Edit details').click();
  await courses.field('Course name').fill(name);
  await courses.toContent(name);
  await courses.toPreview(name);
}

/** The list has one course of the two names: the one typed last. */
async function hasOnlyLater(courses: CoursesPage): Promise<void> {
  await courses.open();
  await courses.search.fill('Price talk');
  await expect(courses.main.getByText(LATER, { exact: true })).toHaveCount(1);
  await expect(courses.main.getByText(FIRST, { exact: true })).toHaveCount(0);
}

test('words changed after a lost answer are saved on the course the first try made', async ({
  page,
  signInAs,
}) => {
  await signInAs('admin');
  const courses = await named(page, FIRST);
  await loseNext(page, true);
  await courses.button(SAVE).click();
  await expect(courses.main.getByRole('alert')).toContainText('may already be in your list');
  await expectSound(page);

  await rename(courses, LATER);
  await courses.button(SAVE).click();

  await expect(page).toHaveURL(ITS_PAGE);
  await hasOnlyLater(courses);
});

test('a first request that arrives last changes nothing of the course', async ({
  page,
  signInAs,
}) => {
  await signInAs('admin');
  const courses = await named(page, FIRST);
  const held = await loseNext(page, false);
  await courses.button(SAVE).click();
  await expect(courses.main.getByRole('alert')).toContainText('may already be in your list');
  await rename(courses, LATER);
  await courses.button(SAVE).click();
  await expect(page).toHaveURL(ITS_PAGE);

  await arrive(page, held());

  await hasOnlyLater(courses);
});

test('the form for a new video saves words changed after a lost answer, and goes on', async ({
  page,
  signInAs,
}) => {
  await signInAs('author');
  const upload = new VideoUploadPage(page);
  const { courses } = upload;
  await courses.open('/admin/courses/library');
  await upload.button('Add to library').click();
  await page.getByRole('button', { name: 'Upload a video', exact: true }).click();
  await courses.field('Course name').fill(FIRST);
  await loseNext(page, true);
  await upload.button('Next: choose the file').click();
  await expect(courses.main.getByRole('alert')).toContainText('could not be reached');

  await courses.field('Course name').fill(LATER);
  await upload.button('Next: choose the file').click();

  await expect(courses.heading('Upload a video')).toBeVisible();
  const id = /courses\/([^/]+)\/video/.exec(page.url())?.[1] as string;
  await courses.open(`${COURSES_PATH}/${id}`);
  await expect(courses.heading(LATER)).toBeVisible();
});
