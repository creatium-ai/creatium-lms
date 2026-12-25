import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { linesOf } from '../../../helpers/one-line';
import { expectSound } from '../../../helpers/sound';
import { cutOff } from '../../../helpers/table-fit';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const LONG = 240_000;
/** Below this there is a list in place of the table. */
const TABLE_PX = 560;
const LINE = 'Everyone enrolled, now or before.';
const THIS_YEAR = new RegExp(`\\b${new Date().getFullYear()}\\b`);

test.skip(noMockApi, 'signs in through the mock API');

test('the people of a course: who they are, and dates without the year it is', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  await expect(courses.main.getByText(LINE)).toBeVisible();
  await expect(courses.learners.getByText('Lena Tanaka')).toBeVisible();
  await expect(courses.learners).not.toContainText(THIS_YEAR);
  await expectSound(page);
});

test('no column is cut off, and no date breaks, at every size', async ({
  page,
  signInAs,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(LONG);
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  await atEverySize(page, async () => {
    const width = page.viewportSize()?.width ?? 0;
    await expect(courses.main.getByText(LINE)).toBeVisible();
    await expect(courses.learners.getByText('Lena Tanaka')).toBeVisible();
    if (width < TABLE_PX) {
      return;
    }
    expect(await cutOff(courses.learners), `cut off at ${width}`).toBeLessThanOrEqual(0);
    const dates = await linesOf(courses.learners.locator('tbody time'));
    expect(dates.length).toBeGreaterThan(0);
    expect(Math.max(...dates), 'lines of a date').toBe(1);
  });
});
