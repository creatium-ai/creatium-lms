import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { linesOf } from '../../../helpers/one-line';
import { COURSES } from '../../../mock-api/courses-data';
import { LONG_NAME } from '../../../mock-api/scored-class';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');
test.skip(({ isMobile }) => isMobile, 'a phone has a list in place of the table');

const WIDTHS = [768, 1024, 1280, 1366, 1440, 1920];
/** From a small laptop on, the menu of a row is in view without a scroll. */
const LAPTOP = 1280;
const DATED = ['Progress', 'Score', 'Due date', 'Time spent', 'Last active', 'Enrolled'];
const UNDATED = DATED.filter((column) => column !== 'Due date');
/** These never break. A date may, where a score and a due date leave it no room. */
const WHOLE = ['Progress', 'Score', 'Time spent'];

interface Shown {
  columns: readonly string[];
  /** One for the score, and one for the lesson it is from. */
  scoreLines: number;
  /** From this width on the dates stand on one line too. */
  datesWholeFrom: number;
}

const cellsOf = (table: Locator, column: number): Locator =>
  table.locator(`tbody td:nth-child(${column + 2})`);

async function expectWhole(table: Locator, shown: Shown, whole: readonly string[]) {
  for (const [index, column] of shown.columns.entries()) {
    if (whole.includes(column)) {
      const lines = await linesOf(cellsOf(table, index));
      const most = column === 'Score' ? shown.scoreLines : 1;
      expect(Math.max(...lines), `lines of each cell of ${column}: ${lines.join(' ')}`).toBe(most);
    }
  }
}

/** How far the menu of the row that needs most room stands past the edge of its card. */
const menuPastEdge = (table: Locator): Promise<number> =>
  table.evaluate((all) => {
    const card = all.parentElement?.getBoundingClientRect().right ?? 0;
    const menus = [...all.querySelectorAll('tbody td:last-child button')];
    return Math.max(...menus.map((menu) => menu.getBoundingClientRect().right - card));
  });

async function expectFits(page: Page, table: Locator, shown: Shown): Promise<void> {
  await expect(table.getByText(LONG_NAME)).toBeVisible();
  await expect(table.getByRole('columnheader')).toContainText(['Learner', ...shown.columns]);
  for (const width of WIDTHS) {
    await test.step(`at ${width}`, async () => {
      await page.setViewportSize({ width, height: 900 });
      const isRoomy = width >= shown.datesWholeFrom;
      await expectWhole(table, shown, isRoomy ? shown.columns : WHOLE);
      await expectNoHorizontalOverflow(page);
      if (width >= LAPTOP) {
        expect(await menuPastEdge(table), 'the menu past the card').toBeLessThanOrEqual(0);
      }
    });
  }
}

test('a score takes no fact of a learner apart, and no menu out of view', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const table = courses.main.getByRole('table');
  await controlCourses(request, await signInAs('admin'), { op: 'score' });

  await test.step('beside a due date', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.packaged}`);
    await expectFits(page, table, { columns: DATED, scoreLines: 1, datesWholeFrom: 1920 });
  });

  await test.step('without one', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.manyModules}`);
    await expect(table.getByRole('columnheader', { name: 'Due date' })).toHaveCount(0);
    await expectFits(page, table, { columns: UNDATED, scoreLines: 2, datesWholeFrom: 0 });
  });
});
