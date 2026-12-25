import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, COURSES_PATH } from '../../../pages/courses-page';
import { LibraryPage } from '../../../pages/library-page';
import { ModulesPage } from '../../../pages/modules-page';

const WATCH = 'https://www.youtube.com/watch?v=abcDEF123_-';
const FILE = 'https://media.example.org/talk.mp4?signature=ab12';
const NOTE = /This is the address of a video page/;
const REFUSED = 'Make this a link, or give the address of the video file itself.';
const TITLE = 'Price talk';

test.skip(noMockApi, 'signs in through the mock API');

test.beforeEach(async ({ page }) => {
  // The page of a course can show the video, and no test asks another site for anything.
  await page.route('https://www.youtube.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>A video</title>' }),
  );
});

const makeLink = (part: Locator): Locator =>
  part.getByRole('button', { name: 'Make it a link', exact: true });

/** The note and its button are on the page at every size, and nothing is cut off. */
async function expectNoteFits(page: Page, part: Locator): Promise<void> {
  const own = page.viewportSize();
  for (const { width, height } of [...SIZES, ...EDGE_SIZES]) {
    await page.setViewportSize({ width, height });
    await makeLink(part).scrollIntoViewIfNeeded();
    await expect(makeLink(part)).toBeInViewport({ ratio: 1 });
    await expectSound(page);
  }
  if (own) {
    await page.setViewportSize(own);
  }
}

test('a video page given as a file in a new course becomes a link in one press', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  const modules = new ModulesPage(page);
  const { dialog } = courses;
  await signInAs('author');
  await courses.startCourse('Talking about price');
  await courses.startItem();
  await dialog.getByRole('radio', { name: 'A video file' }).check();

  await test.step('it is said at the field, and the lesson does not go in', async () => {
    await courses.dialogField('Address').fill(WATCH);
    await courses.dialogField('Title').fill(TITLE);
    await courses.dialogField('Minutes').fill('4');
    await expect(dialog.getByText(NOTE)).toBeVisible();
    await courses.dialogButton('Add').click();
    await expect(courses.dialogField('Address')).toBeFocused();
    await expect(dialog.getByText(REFUSED)).toBeVisible();
    if (isMobile) {
      await expectTouchTarget(makeLink(dialog), 'make it a link');
    }
    await expectNoteFits(page, dialog);
  });

  await test.step('one press makes it a link that plays on the course page', async () => {
    await makeLink(dialog).click();
    await expect(dialog.getByRole('radio', { name: 'A link or embed code' })).toBeChecked();
    await expect(dialog.getByRole('switch', { name: 'Show inside the course page' })).toBeChecked();
    await expect(courses.dialogField('Address')).toBeFocused();
    await expect(courses.dialogField('Address')).toHaveValue(WATCH);
    await expect(courses.dialogField('Title')).toHaveValue(TITLE);
    await expect(dialog.getByText(NOTE)).toHaveCount(0);
    await expect(dialog.getByText(REFUSED)).toHaveCount(0);
    await expectSound(page);
    await courses.dialogButton('Add').click();
  });

  await test.step('a real file still goes in as a video', async () => {
    await expect(dialog.getByRole('radio', { name: 'A video file' })).toBeChecked();
    await courses.dialogField('Address').fill(FILE);
    await courses.dialogField('Title').fill('Watch this');
    await expect(dialog.getByText(NOTE)).toHaveCount(0);
    await dialog.getByRole('button', { name: /^Add(ed)?$/ }).click();
    await courses.dialogButton('Done').click();
    await modules.expectOutline([['Untitled', TITLE, 'Watch this']]);
    await expectSound(page);
  });
});

test('a video page added to the library as a video becomes a link, and stays one', async ({
  page,
  signInAs,
}) => {
  test.slow();
  const library = new LibraryPage(page);
  await signInAs('author');
  await library.open();
  await library.startItem('Video');
  await library.field('Link').fill(WATCH);
  await library.field('Title').fill(TITLE);
  await library.dialogButton('Add to library').click();
  await expect(library.dialog.getByText(REFUSED)).toBeVisible();
  await expect(library.field('Link')).toBeFocused();
  await expectNoteFits(page, library.dialog);

  await makeLink(library.dialog).click();
  await expect(library.field('Title')).toHaveValue(TITLE);
  await expectSound(page);
  await library.dialogButton('Add to library').click();
  await expect(library.main.getByText(`${TITLE} is in the library.`)).toBeVisible();

  await library.chooseAction(TITLE, 'Edit');
  const link = library.editDialog.getByRole('textbox', { name: 'Link' });
  await expect(link).toHaveValue(WATCH);
  await expect(
    library.editDialog.getByRole('switch', { name: 'Show inside the course page' }),
  ).toBeChecked();
  await expect(library.editDialog.getByText(NOTE)).toHaveCount(0);
});

test('a library video changed to a video page is asked to be a link', async ({
  page,
  signInAs,
}) => {
  const library = new LibraryPage(page);
  const dialog = library.editDialog;
  const save = dialog.getByRole('button', { name: 'Save', exact: true });
  await signInAs('author');
  await library.open();
  await library.chooseAction('Why price objections happen', 'Edit');
  await dialog.getByRole('textbox', { name: 'Link' }).fill('https://vimeo.com/76979871');
  await save.click();
  await expect(dialog.getByText(REFUSED)).toBeVisible();
  await expectSound(page);
  await makeLink(dialog).click();
  await expect(
    dialog.getByRole('switch', { name: 'Show inside the course page' }),
  ).not.toBeChecked();
  await save.click();
  await expect(library.main.getByText('Why price objections happen is saved.')).toBeVisible();
});

test('a course that plays one video says it too, and takes the page as a link', async ({
  page,
  signInAs,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.open(`${COURSES_PATH}/${COURSES.noLength}/edit`);
  await courses.field('Address').fill(WATCH);
  await expect(courses.main.getByText(NOTE)).toBeVisible();
  await courses.button('Save changes').click();
  await expect(courses.field('Address')).toBeFocused();
  await expect(courses.main.getByText(REFUSED)).toBeVisible();
  await expectNoteFits(page, courses.main);

  await makeLink(courses.main).click();
  await expect(courses.main.getByRole('radio', { name: 'A page or PDF' })).toBeChecked();
  await expect(courses.main.getByText(REFUSED)).toHaveCount(0);
  await courses.button('Save changes').click();
  await expect(page).toHaveURL(new RegExp(`${COURSES.noLength}(\\?changed=1)?$`));
  await courses.open(`${COURSES_PATH}/${COURSES.noLength}/edit`);
  await expect(courses.field('Address')).toHaveValue(WATCH);
  await expect(courses.main.getByRole('radio', { name: 'A page or PDF' })).toBeChecked();
});
