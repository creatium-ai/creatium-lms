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

const COLUMNS = [
  'Learner',
  'Progress',
  'Score',
  'Due date',
  'Time spent',
  'Last active',
  'Enrolled',
];
const WIDTHS = [768, 1024, 1280, 1366, 1920];
/** From this width on nothing of the table has to be scrolled to. */
const ALL_IN_VIEW = { withDueDate: 1920, without: 1366 } as const;

/** How much of the table its card hides until it is scrolled. */
const hiddenIn = (table: Locator): Promise<number> =>
  table.evaluate(({ parentElement: card }) => (card ? card.scrollWidth - card.clientWidth : 0));

async function expectOneLine(page: Page, table: Locator, inView: number): Promise<void> {
  const facts = table.locator('tbody td:not(:first-child), thead th:not(:first-child)');
  for (const width of WIDTHS) {
    await test.step(`at ${width}`, async () => {
      await page.setViewportSize({ width, height: 900 });
      const lines = await linesOf(facts);
      expect(Math.max(...lines), `lines of each cell: ${lines.join(' ')}`).toBe(1);
      await expectNoHorizontalOverflow(page);
      if (width >= inView) {
        expect(await hiddenIn(table), 'hidden until it is scrolled').toBeLessThanOrEqual(0);
      }
    });
  }
}

test('every fact of a learner stands on one line, beside a score and a long name', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const table = courses.main.getByRole('table');
  await controlCourses(request, await signInAs('admin'), { op: 'score' });

  await test.step('with a due date', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.packaged}`);
    await expect(table.getByText(LONG_NAME)).toBeVisible();
    await expect(table.getByRole('columnheader')).toContainText(COLUMNS);
    await expectOneLine(page, table, ALL_IN_VIEW.withDueDate);
  });

  await test.step('without one', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.manyModules}`);
    await expect(table.getByText(LONG_NAME)).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Due date' })).toHaveCount(0);
    await expectOneLine(page, table, ALL_IN_VIEW.without);
  });
});
