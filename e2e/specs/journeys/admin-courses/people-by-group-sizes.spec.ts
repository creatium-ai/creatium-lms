import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { expectInside } from '../../../helpers/inside';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { LONG_UNIT_NAME, UNITS } from '../../../mock-api/org-tree-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const PHONE = 600;
const REPORT = `${REPORT_PATH}/${COURSES.crowded}?course=Data+privacy`;

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  expect(box).not.toBeNull();
  return box!;
};

/** The search stands before the status: on a row of its own on a phone, else on one line with it. */
async function expectPlaces(page: Page, courses: CoursesPage): Promise<void> {
  const [among, status, file] = [
    await boxOf(courses.amongFilter),
    await boxOf(courses.learnerFilter),
    await boxOf(courses.button('Export CSV')),
  ];
  if (page.viewportSize()!.width < PHONE) {
    expect(among.y + among.height, 'above the status').toBeLessThan(status.y);
    expect(among.width, 'as wide as the row').toBeCloseTo(file.x + file.width - status.x, 0);
    await expectTouchTarget(courses.amongFilter, 'team or group');
    return;
  }
  expect(among.x + among.width, 'before the status').toBeLessThan(status.x);
  expect(Math.abs(among.y - status.y), 'tops').toBeLessThan(1);
  expect(Math.abs(among.height - status.height), 'heights').toBeLessThan(1);
}

/** Cut at the end with a mark, and never wider than the button. */
const isCutWithDots = (button: Locator): Promise<boolean> =>
  button.evaluate((element) =>
    [...element.querySelectorAll('span')].some(
      (part) =>
        part.scrollWidth > part.clientWidth && getComputedStyle(part).textOverflow === 'ellipsis',
    ),
  );

test('the search for a team or group has its place at every size', async ({ page, signInAs }) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT);
  await atEverySize(page, async () => {
    await expectPlaces(page, courses);
    expect(await isCutWithDots(courses.amongFilter), 'its words are whole').toBe(false);
  });
});

test('the file and enrolling share one row, also where the search leaves no room for them', async ({
  page,
  signInAs,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT);
  await atEverySize(page, async () => {
    if (page.viewportSize()!.width >= PHONE) {
      const [among, file, enroll] = [
        await boxOf(courses.amongFilter),
        await boxOf(courses.button('Export CSV')),
        await boxOf(courses.button('Enroll people')),
      ];
      expect(Math.abs(file.y - enroll.y), 'tops').toBeLessThan(1);
      expect(enroll.x - (file.x + file.width), 'side by side').toBeCloseTo(12, 0);
      if (file.y > among.y + 1) {
        expect(file.x, 'below the search').toBeCloseTo(among.x, 0);
      }
    }
  });
});

test('a long name is cut on the button, and whole under it and on the card', async ({
  page,
  signInAs,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${REPORT}&team=${UNITS.longName}`);
  const words = courses.main.getByText(`Only ${LONG_UNIT_NAME}, a team in Support.`);
  const nobody = courses.main.getByText(`Nobody in ${LONG_UNIT_NAME} is in this course`);
  await atEverySize(page, async () => {
    await expectPlaces(page, courses);
    expect(await isCutWithDots(courses.amongFilter)).toBe(true);
    await expect(words).toBeVisible();
    await expectInside(nobody, courses.emptyCard);
  });
});

test('a long name stands whole in the list, and over no other row', async ({ page, signInAs }) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${REPORT}&team=${UNITS.longName}`);
  const chosen = page.getByRole('option', { selected: true });
  for (const width of [360, 768, 1280]) {
    await test.step(`${width} px`, async () => {
      await page.setViewportSize({ width, height: 800 });
      await courses.amongFilter.click();
      await expect(chosen).toContainText(LONG_UNIT_NAME);
      await expect(chosen).toContainText('A team in Support');
      expect(await isCutWithDots(chosen), 'cut').toBe(false);
      await expectInside(chosen.getByText(LONG_UNIT_NAME), chosen);
      await page.keyboard.press('Escape');
    });
  }
});
