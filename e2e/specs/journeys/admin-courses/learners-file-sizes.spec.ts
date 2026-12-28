import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { linesOf } from '../../../helpers/one-line';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const PHONE = 600;
/** Where the row is this wide, the line about the list stands beside the filters. */
const ROOMY = 1000;
/** Narrower, the file goes to a second row where enrolling stands after it. */
const ONE_ROW = 640;
const REPORT = `${REPORT_PATH}/${COURSES.crowded}?course=Data+privacy`;

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  expect(box).not.toBeNull();
  return box!;
};
/** Whether the words are cut short, or stand past the button's edges. */
const isCut = (control: Locator): Promise<boolean> =>
  control.evaluate((button) => {
    const edges = button.getBoundingClientRect();
    return [...button.querySelectorAll('span')]
      .filter((part) => part.childElementCount === 0 && part.textContent !== '')
      .some((words) => {
        const { left, right } = words.getBoundingClientRect();
        return (
          words.scrollWidth > words.clientWidth || left < edges.left + 8 || right > edges.right - 8
        );
      });
  });

/** The filter and the button stand on one line, equally high, with their words whole. */
async function expectOneRow(filter: Locator, file: Locator, width: number): Promise<void> {
  const [left, right] = [await boxOf(filter), await boxOf(file)];
  expect(Math.abs(left.y - right.y), 'tops').toBeLessThan(1);
  expect(Math.abs(left.height - right.height), 'heights').toBeLessThan(1);
  expect(right.x - (left.x + left.width), 'room between them').toBeGreaterThanOrEqual(8);
  expect([await isCut(filter), await isCut(file)], 'words cut').toEqual([false, false]);
  if (width < PHONE) {
    expect(Math.abs(left.width - right.width), 'half of the row each').toBeLessThan(2);
    await expectTouchTarget(filter, 'filter');
    await expectTouchTarget(file, 'Export CSV');
  }
}

/** Who the list is of: on the filter's line and centered on it, or whole and under the row. */
async function expectLead(lead: Locator, filter: Locator, list: Locator): Promise<void> {
  const [words, menu, { width }] = [await boxOf(lead), await boxOf(filter), await boxOf(list)];
  if (width < ROOMY) {
    expect(words.y, 'under the row').toBeGreaterThanOrEqual(menu.y + menu.height);
    return;
  }
  expect(await linesOf(lead), 'on one line').toEqual([1]);
  const middle = (box: typeof words) => box.y + box.height / 2;
  expect(Math.abs(middle(words) - middle(menu)), 'off the middle').toBeLessThan(1.5);
  expect(words.x - (menu.x + menu.width), 'gap after the filter').toBeCloseTo(12, 0);
}

const EVERYONE = 'Everyone enrolled, now or before.';
const TEAMS = 'People of your teams who are enrolled, now or before.';

for (const { name, who, words, open } of [
  {
    name: 'the People tab',
    who: 'admin',
    words: EVERYONE,
    open: async (courses: CoursesPage) => {
      await courses.openCourse(COURSES.crowded);
      await courses.openTab('People');
    },
  },
  {
    name: 'Analytics',
    who: 'admin',
    words: EVERYONE,
    open: (courses: CoursesPage) => courses.open(REPORT),
  },
  {
    name: 'Analytics for a manager of teams',
    who: 'unit-manager',
    words: TEAMS,
    open: (courses: CoursesPage) => courses.open(REPORT),
  },
] as const) {
  test(`the filter and the file share one row at every size: ${name}`, async ({
    page,
    signInAs,
  }) => {
    test.slow();
    const courses = new CoursesPage(page);
    await signInAs(who);
    await open(courses);
    await expect(courses.learnerNames.first()).toBeVisible();
    const file = courses.button('Export CSV');
    const section = courses.main.getByRole('region', { name: 'Learners' });
    const lead = courses.main.getByText(words);
    const enrolls = (await section.getByRole('button', { name: 'Enroll people' }).count()) > 0;
    await atEverySize(page, async () => {
      const { width } = page.viewportSize()!;
      if (!enrolls || width < PHONE || (await boxOf(section)).width >= ONE_ROW) {
        await expectOneRow(courses.learnerFilter, file, width);
      }
      await expectLead(lead, courses.learnerFilter, section);
      if (words === EVERYONE) {
        expect(await linesOf(lead), 'the short line never breaks').toEqual([1]);
      }
    });
  });
}

test('every choice of the filter is read whole on the narrowest phone', async ({
  page,
  signInAs,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT);
  for (const which of ['Done', 'Overdue', 'Not done', 'Not started', 'All learners']) {
    await courses.showLearners(which);
    expect(await isCut(courses.learnerFilter), which).toBe(false);
  }
});

for (const width of [320, 1280]) {
  test(`the button says a file is being made, and keeps its width at ${width}`, async ({
    page,
    signInAs,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    const courses = new CoursesPage(page);
    await signInAs('admin');
    await courses.open(REPORT);
    let give = (): void => undefined;
    const held = new Promise<void>((resolve) => (give = resolve));
    let asked = 0;
    await page.route('**/export?*', async (route) => {
      asked += 1;
      await held;
      await route.continue();
    });
    const { width: before } = await boxOf(courses.button('Export CSV'));
    await courses.button('Export CSV').click();
    const busy = courses.button('Exporting');
    await expect(busy).toBeVisible();
    expect((await boxOf(busy)).width).toBeCloseTo(before, 0);
    expect(await isCut(busy)).toBe(false);
    await busy.click();
    const saved = page.waitForEvent('download');
    give();
    await saved;
    await expect(courses.button('Export CSV')).toBeVisible();
    expect(asked, 'asked for once').toBe(1);
  });
}
