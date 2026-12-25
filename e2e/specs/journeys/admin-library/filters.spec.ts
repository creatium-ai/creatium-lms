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
  await expect(library.main.getByText('Videos, pages, coaches and roleplays')).toBeVisible({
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

for (const path of [LIBRARY_PATH, OWN_PATH]) {
  test(`the filters fit at every size: ${path}`, async ({ page, signInAs, isMobile }) => {
    test.skip(isMobile, 'sets its own sizes');
    test.setTimeout(LONG);
    const library = new LibraryPage(page);
    await signInAs('admin');
    await library.open(path);
    await atEverySize(page, async () => {
      const menu = await library.main.getByRole('combobox').first().boundingBox();
      const search = await library.main.getByRole('searchbox').boundingBox();
      const pill = await library.button(OWN).boundingBox();
      const width = page.viewportSize()?.width ?? 0;
      expect(menu && search && pill).toBeTruthy();
      if (menu && search && pill && width >= ONE_ROW_PX && path === LIBRARY_PATH) {
        const middles = [menu, search, pill].map(({ y, height }) => y + height / 2);
        expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(SLACK_PX);
      }
    });
  });
}
