import { expect, test } from '../../../fixtures/test';
import { controlLibrary } from '../../../helpers/library-api';
import { noMockApi } from '../../../helpers/mock-api';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { LIBRARY_ITEMS } from '../../../mock-api/library-data';
import { BROKEN_REQUEST_ID } from '../../../mock-api/personas';
import { AdminShellPage } from '../../../pages/admin-shell-page';
import { COURSES_PATH } from '../../../pages/courses-page';
import { LibraryPage, LIBRARY_PATH } from '../../../pages/library-page';

const FIRST_ITEMS = 6;
/** Those of the library, and the one uploaded video. */
const ALL = LIBRARY_ITEMS.length + 1;
const TITLE = 'Closing a deal over the phone';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin adds a coach to the library and finds it again', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const library = new LibraryPage(page);
  const shell = new AdminShellPage(page);
  await signInAs('admin');

  await test.step('the library is in the menu, next to the courses', async () => {
    await library.open(COURSES_PATH);
    if (isMobile) {
      await shell.openMenuButton.click();
    }
    await shell.menuLink('Library').click();
    await expect(page).toHaveURL(new RegExp(`${LIBRARY_PATH}$`));
    await expect(library.heading).toBeVisible();
    await expect(library.cards).toHaveCount(FIRST_ITEMS);
    await expectSound(page);
    if (isMobile) {
      await expectTouchTarget(library.search, 'search');
      await expectTouchTarget(library.type.getByRole('button').first(), 'type');
      await expectTouchTarget(library.button('Add to library'), 'add to library');
    }
  });

  await test.step('an item that is not finished says what is missing', async () => {
    await library.button('Add to library').click();
    await expect(library.choice('Upload a package')).toBeVisible();
    await expectSound(page);
    if (isMobile) {
      await expectTouchTarget(library.choice('Coach'), 'coach');
    }
    await library.choice('Coach').click();
    await expectSound(page);
    await library.dialogButton('Add to library').click();
    await expect(library.field('Link')).toBeFocused();
    await expect(library.dialog.getByText('Give the ID in letters')).toBeVisible();
    await expectSound(page);
  });

  await test.step('a finished one goes to the front of the library', async () => {
    await library.field('Link').fill('https://coach.example.org');
    await library.field('ID').fill('closing-1');
    await library.field('Title').fill(TITLE);
    await library.dialogButton('Add to library').click();
    await expect(library.dialog).toHaveCount(0);
    await expect(library.main.getByText(`${TITLE} is in the library.`)).toBeVisible();
    await expect(library.cards.first()).toContainText(TITLE);
    await expect(library.cards.first()).toContainText('Coach');
    await expect(library.button('Add to library')).toBeFocused();
    await expectSound(page);
  });

  await test.step('it is found by a word of its title and by its type', async () => {
    await library.open();
    await library.search.fill('closing');
    await expect(page).toHaveURL(/\?q=closing$/);
    await expect(library.cards).toHaveCount(1);
    await library.chooseType('Coaches');
    await expect(page).toHaveURL(/type=coach/);
    await expect(library.cards).toHaveText([new RegExp(TITLE)]);
    await library.chooseType('Videos');
    await expect(library.main.getByText('Nothing matches that search')).toBeVisible();
    await expectSound(page);
    await library.main.getByRole('link', { name: 'Clear search and filters' }).click();
    await expect(library.cards).toHaveCount(FIRST_ITEMS);
  });
});

test('Show all shows the rest and moves focus to them', async ({ page, signInAs }) => {
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open();
  await library.button(`Show all ${ALL}`).click();
  await expect(library.cards).toHaveCount(ALL);
  await expect(library.main.getByRole('region', { name: 'Library items' })).toBeFocused();
  await expect(library.button(`Show all ${ALL}`)).toHaveCount(0);
  await expectSound(page);
  await page.goBack();
  await expect(library.cards).toHaveCount(FIRST_ITEMS);
});

test('an uploaded video is found among the videos and opens', async ({ page, signInAs }) => {
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open();
  await library.chooseType('Videos');
  await library.search.fill('warehouse');
  await expect(library.cards).toHaveText([/Warehouse safety.*Uploaded video/]);
  await expectSound(page);
  await library.cards.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/admin/courses/${COURSES.uploaded}$`));
  await expect(library.main.getByRole('heading', { level: 1 })).toHaveText('Warehouse safety');
});

test('an empty library and one that cannot be read say so', async ({ page, signInAs, request }) => {
  const library = new LibraryPage(page);
  const token = await signInAs('admin');
  await controlLibrary(request, token, { op: 'fail', on: true });
  await library.open();
  await expect(library.main.getByText('Something went wrong')).toBeVisible();
  await expect(library.main.getByText(BROKEN_REQUEST_ID)).toBeVisible();
  await expectSound(page);
  await controlLibrary(request, token, { op: 'fail', on: false });
  await controlLibrary(request, token, { op: 'empty' });
  await library.button('Try again').click();
  await expect(library.main.getByText('Nothing in the library yet')).toBeVisible();
  await expectSound(page);
});

test('the library and its popup fit every size', async ({ page, signInAs, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.slow();
  const library = new LibraryPage(page);
  await signInAs('admin');
  for (const { name, width, height } of [...SIZES, ...EDGE_SIZES]) {
    await test.step(name, async () => {
      await page.setViewportSize({ width, height });
      await library.open();
      await expect(library.button('Add to library')).toBeInViewport();
      await expectSound(page);
      await library.button('Add to library').click();
      await expect(library.choice('Video')).toBeInViewport();
      await expectSound(page);
      await library.choice('Video').click();
      await expect(library.dialogButton('Add to library')).toBeInViewport();
      await expectSound(page);
    });
  }
});
