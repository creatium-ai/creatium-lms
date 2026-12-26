import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { CoursesPage, OWN_PATH } from '../../../pages/courses-page';
import { LibraryPage, LIBRARY_PATH } from '../../../pages/library-page';

const LONG = 240_000;
const OWN = 'On their own';
/** From this width on, the filters and the search stand in one row. */
const ONE_ROW_PX = 1280;
const SLACK_PX = 1;
/** From here on the filters have a line of their own at least. */
const TABLET_PX = 768;

test.skip(noMockApi, 'signs in through the mock API');

test('what is assigned on its own is one more filter of the library', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const library = new LibraryPage(page);
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await library.open();
  await expect(library.main.getByText('Videos, pages, files, coaches and roleplays')).toBeVisible({
    visible: !isMobile,
  });
  await expect(library.main.getByRole('link', { name: /on their own/i })).toHaveCount(0);
  await expect(library.type.getByRole('button').last()).toHaveText(OWN);
  if (isMobile) {
    await expectTouchTarget(library.button(OWN), OWN);
  }

  await test.step('it takes the search along, and shows the courses', async () => {
    await library.search.fill('working');
    await expect(page).toHaveURL(/\?q=working$/);
    await library.chooseType(OWN);
    await expect(page).toHaveURL(new RegExp(`${OWN_PATH}\\?q=working$`));
    await expect(library.button(OWN)).toHaveAttribute('aria-pressed', 'true');
    await expect(courses.course('Working at height')).toBeVisible();
    await expectSound(page);
  });

  await test.step('the type of these is one press away, and an old address still has it', async () => {
    await courses.open(`${OWN_PATH}?type=scorm`);
    await expect(courses.filter('Type')).toContainText('SCORM');
    await expect(courses.course('Working at height')).toBeVisible();
    if (isMobile) {
      await expectTouchTarget(courses.filter('Type'), 'type');
    }
  });

  await test.step('another filter leads back', async () => {
    await library.chooseType('Videos');
    await expect(page).toHaveURL(new RegExp(`${LIBRARY_PATH}\\?type=video$`));
    await expect(library.button('Videos')).toHaveAttribute('aria-pressed', 'true');
    await expect(library.cards.first()).toBeVisible();
  });
});

test('something is added from the view of what is assigned on its own', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const title = 'Team handbook';
  const library = new LibraryPage(page);
  await signInAs('admin');
  await library.open(OWN_PATH);
  const add = library.button('Add to library');
  if (isMobile) {
    await expectTouchTarget(add, 'add to library');
  }

  await test.step('an item goes to the library, and the words lead there', async () => {
    await library.startItem();
    await library.field('Link').fill('https://example.org/handbook');
    await library.field('Title').fill(title);
    await library.dialogButton('Add to library').click();
    await expect(library.main.getByText(`${title} is in the library.`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${OWN_PATH}$`));
    await expect(add).toBeFocused();
    await expectSound(page);
    await library.main.getByRole('link', { name: 'Go to the library' }).click();
    await expect(page).toHaveURL(new RegExp(`${LIBRARY_PATH}$`));
    await expect(library.cards.first()).toContainText(title);
  });

  await test.step('what is assigned on its own has a page of its own', async () => {
    await library.open(OWN_PATH);
    await add.click();
    await expectSound(page);
    await library.choice('Assessment').click();
    await expect(library.main.getByRole('heading', { level: 1 })).not.toHaveText('Library');
  });
});

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function boxOf(part: Locator): Promise<Box> {
  const box = await part.boundingBox();
  expect(box).not.toBeNull();
  return box ?? { x: 0, y: 0, width: 0, height: 0 };
}

/** The parts stand level, by their middles. */
async function expectLevel(what: string, ...parts: Locator[]): Promise<void> {
  const boxes = await Promise.all(parts.map(boxOf));
  const middles = boxes.map(({ y, height }) => y + height / 2);
  expect(Math.max(...middles) - Math.min(...middles), what).toBeLessThanOrEqual(SLACK_PX);
}

for (const path of [LIBRARY_PATH, OWN_PATH]) {
  test(`the filters fit at every size: ${path}`, async ({ page, signInAs, isMobile }) => {
    test.skip(isMobile, 'sets its own sizes');
    test.setTimeout(LONG);
    const library = new LibraryPage(page);
    await signInAs('admin');
    await library.open(path);
    const menu = library.main.getByRole('combobox').first();
    const search = library.main.getByRole('searchbox');
    await atEverySize(page, async () => {
      const width = page.viewportSize()?.width ?? 0;
      if (width >= TABLET_PX) {
        await expectLevel('the filters', library.button('All'), library.button(OWN));
        await expectLevel('the menu and the search', menu, search);
      }
      if (width >= ONE_ROW_PX && path === LIBRARY_PATH) {
        await expectLevel('all in one row', library.button(OWN), menu);
      }
    });
  });
}

test('cards or rows keeps its size beside the two menus of a phone', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.skip(!isMobile, 'a phone has the narrow row');
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(OWN_PATH);
  for (const width of [320, 360, 390, 430]) {
    await test.step(`at ${width}`, async () => {
      await page.setViewportSize({ width, height: 800 });
      const look = await boxOf(courses.main.getByRole('group', { name: 'Show courses as' }));
      const [cards, rows] = [await boxOf(courses.look('Cards')), await boxOf(courses.look('List'))];
      expect(look.width - cards.width - rows.width).toBeLessThanOrEqual(SLACK_PX);

      const search = await boxOf(courses.main.getByRole('searchbox'));
      const status = courses.filter('Status');
      const under = search.y + search.height;
      expect((await boxOf(status)).y, 'under the search').toBeGreaterThan(under);
      await expectLevel('the menus side by side', status, courses.filter('Type'));
      const row = await boxOf(courses.main.getByRole('search'));
      const [end, edge] = [look.x + look.width, row.x + row.width];
      expect(Math.abs(end - edge), 'the switch at the end').toBeLessThanOrEqual(SLACK_PX);
    });
  }
});
