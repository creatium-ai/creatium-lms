import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { linesOf } from '../../../helpers/one-line';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

const LONG = 240_000;
/** From a small laptop on, the table has every column. */
const LAPTOP_PX = 1280;
/** Below this there is a list in place of the table. */
const TABLE_PX = 760;
const EVERY_COLUMN = ['Learner', 'Progress', 'Due date', 'Last active', 'Enrolled'];
const LATE = 'Lena Tanaka';
/** The mock enrolls everyone on the same day. */
const ENROLLED = new Date('2026-11-02T10:00:00.000Z');
const YEAR = ENROLLED.getUTCFullYear() === new Date().getUTCFullYear() ? '' : ' 2026';

test.skip(noMockApi, 'signs in through the mock API');

/** How far the table is wider than the box it scrolls in. */
const cutOff = (table: Locator): Promise<number> =>
  table.evaluate((all) => {
    const box = all.parentElement;
    return box ? box.scrollWidth - box.clientWidth : Number.NaN;
  });

test('each learner shows dates without the year it is, and what is late', async ({
  page,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${REPORT_PATH}/${COURSES.crowded}`);
  const learners = courses.learners;
  await expect(learners.getByText('Overdue').filter({ visible: true }).first()).toBeVisible();
  if (isMobile) {
    const captions = learners.locator('small');
    await expect(captions.first()).toHaveText(/^Not started · due \d+ \w+( \d{4})?$/);
    await expect(captions.nth(2)).toHaveText(`Completed 1 Dec${YEAR}`);
  } else {
    await expect(learners.getByRole('columnheader')).toContainText(EVERY_COLUMN);
    const cells = learners.getByRole('row', { name: new RegExp(LATE) }).getByRole('cell');
    await expect(cells.getByText('Not yet')).toBeVisible();
    await expect(cells.getByText(`2 Nov${YEAR}`, { exact: true }).last()).toBeVisible();
    await expect(learners.getByText('—').first()).toBeVisible();
  }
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
  const people = async () => {
    await courses.openCourse(COURSES.crowded);
    await courses.openTab('People');
  };
  for (const [place, go] of [
    ['report', () => courses.open(`${REPORT_PATH}/${COURSES.crowded}`)],
    ['People', people],
  ] as const) {
    await test.step(place, async () => {
      await page.setViewportSize({ width: LAPTOP_PX, height: 800 });
      await go();
      await atEverySize(page, async () => {
        const width = page.viewportSize()?.width ?? 0;
        await expect(courses.learners.getByText(LATE)).toBeVisible();
        if (width < TABLE_PX) {
          return;
        }
        if (width >= LAPTOP_PX) {
          await expect(courses.learners.getByRole('columnheader')).toContainText(EVERY_COLUMN);
        }
        expect(await cutOff(courses.learners), `cut off at ${width}`).toBeLessThanOrEqual(0);
        const dates = await linesOf(courses.learners.locator('tbody time:visible'));
        expect(Math.max(...dates), 'lines of a date').toBe(1);
      });
    });
  }
});
