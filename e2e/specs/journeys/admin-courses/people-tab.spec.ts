import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

const LONG = 240_000;
const SLACK_PX = 1;
const SHORT = 'Everyone enrolled, now or before.';

test.skip(noMockApi, 'signs in through the mock API');

test('the people of a course stand on the page itself, under a short line', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  await expect(courses.main.getByRole('heading', { name: 'Learners' })).toBeVisible();
  await expect(courses.main.getByText(SHORT)).toBeVisible();
  await expect(courses.learners.getByText('Lena Tanaka')).toBeVisible();
  await expectSound(page);

  await test.step('the report of the same course keeps its card and its line', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.crowded}`);
    await expect(courses.main.getByText(/first enrolled first/)).toBeVisible();
    await expect(courses.main.getByText(SHORT)).toHaveCount(0);
  });
});

test('they line up with the tabs above them at every size', async ({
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
  const section = courses.main.getByRole('region', { name: 'Learners' });
  await atEverySize(page, async () => {
    await expect(courses.learners.getByText('Lena Tanaka')).toBeVisible();
    const [heading, panel] = await Promise.all([
      courses.main.getByRole('heading', { name: 'Learners' }).boundingBox(),
      courses.main.getByRole('tabpanel').filter({ has: section }).boundingBox(),
    ]);
    expect(Math.abs((heading?.x ?? 0) - (panel?.x ?? Number.NaN))).toBeLessThanOrEqual(SLACK_PX);
  });
});
