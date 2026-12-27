import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { LONG_NAME, MANY_SCORES } from '../../../mock-api/scored-class';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';
import { PeoplePage } from '../../../pages/people-page';

test.skip(noMockApi, 'signs in through the mock API');

/** At every size, and then back to the window the test began with. */
async function fitsEverySize(page: Page, check: () => Promise<void>): Promise<void> {
  const own = page.viewportSize();
  await atEverySize(page, check);
  if (own) {
    await page.setViewportSize(own);
  }
}

test('an admin reads how people did in a test, for a course and for a person', async ({
  page,
  request,
  signInAs,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  const people = new PeoplePage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'score' });

  await test.step('a failed test is what the list says, and the person says which', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.packaged}`);
    await expect(courses.learnerNames).toHaveCount(6);
    await expect(courses.learners.getByText('Failed')).toHaveCount(2);
    await fitsEverySize(page, async () => {
      await expect(courses.learnerNames).toHaveCount(6);
    });
    const about = await courses.openLearner(LONG_NAME);
    await expect(about).toContainText('55%, failed so far');
    await expectSound(page);
    await courses.dialogButton('Close').click();
  });

  await test.step('one score of a course of lessons names its lesson', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.manyModules}`);
    const about = await courses.openLearner(LONG_NAME);
    await expect(about.getByText('Safety quiz')).toBeVisible();
    await expect(about.getByText('85%, passed')).toBeVisible();
    await courses.dialogButton('Close').click();
  });

  await test.step('several scores are a line for each lesson', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.manyModules}`);
    const about = await courses.openLearner('Grace Mbeki');
    await expect(about.getByText('-25%, failed')).toBeVisible();
    await expect(about.getByText('105% so far')).toBeVisible();
    await fitsEverySize(page, async () => {
      await expect(about.getByText('Safety quiz')).toBeVisible();
    });
    await courses.dialogButton('Close').click();
    await expect(about).toHaveCount(0);
  });

  await test.step('many scores start with a few, and all of them can be reached', async () => {
    await courses.learnerNames.last().click();
    await expect(courses.dialog.getByText(/^Lesson \d+$/)).toHaveCount(3);
    await courses.dialogButton(`Show all ${MANY_SCORES}`).click();
    await expect(courses.dialog.getByText(/^Lesson \d+$/)).toHaveCount(MANY_SCORES);
    await fitsEverySize(page, async () => {
      const last = courses.dialog.getByText(`Lesson ${MANY_SCORES}`);
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
    });
    await courses.dialogButton('Close').click();
  });

  await test.step('a course nobody was tested in says nothing of scores', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.link}`);
    const about = await courses.openLearner('Grace Mbeki');
    await expect(about.getByText('Score', { exact: false })).toHaveCount(0);
    await courses.dialogButton('Close').click();
  });

  await test.step('the person’s own page has them beside each course', async () => {
    await people.openPerson(FIXTURES.plain);
    const list = people.main.getByRole('list', { name: 'Courses' });
    await people.coursesTab('Done').click();
    await expect(people.courses.filter({ hasText: 'Working at height' })).toContainText(
      'Score: 85%, passed',
    );
    await expect(list.getByText(/Score/)).toHaveCount(1);
    await people.coursesTab('To do').click();
    await list
      .getByRole('button', { name: '3 scores. Scores in Everything about the product' })
      .click();
    await expect(page.getByRole('dialog').getByRole('row')).toHaveCount(4);
    await expectSound(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await fitsEverySize(page, async () => {
      await expect(list).toBeVisible();
    });
  });
});
