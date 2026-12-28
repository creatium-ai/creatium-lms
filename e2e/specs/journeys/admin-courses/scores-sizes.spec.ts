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
// The first is a box to choose the learners with.
const COLUMNS = ['', 'Name', 'Progress', 'Due', 'Last active'];
const AFTER_THE_NAME = 'tbody td:nth-child(n + 3)';

test('the learners stand on one line each, and only a long name takes more', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const table = courses.main.getByRole('table');
  await controlCourses(request, await signInAs('admin'), { op: 'score' });
  await courses.open(`${REPORT_PATH}/${COURSES.packaged}`);
  await expect(table.getByRole('columnheader')).toHaveText(COLUMNS);
  await expect(table.getByText(LONG_NAME)).toBeVisible();

  for (const width of WIDTHS) {
    await test.step(`at ${width}`, async () => {
      await page.setViewportSize({ width, height: 900 });
      const lines = await linesOf(table.locator(AFTER_THE_NAME));
      expect(Math.max(...lines), `lines of each cell: ${lines.join(' ')}`).toBe(1);
      await expectNoHorizontalOverflow(page);
      const past = await table.evaluate(
        (all) => all.scrollWidth - (all.parentElement?.clientWidth ?? 0),
      );
      expect(past, 'the table past its card').toBeLessThanOrEqual(0);
    });
  }
});
