import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { LONG_NAME } from '../../../mock-api/scored-class';
import { FIXTURES } from '../../../mock-api/people-data';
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
  isMobile,
}) => {
  test.slow();
  const courses = new CoursesPage(page);
  const people = new PeoplePage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'score' });

  /** What the page says of one learner: a line of the table, or of the list on a phone. */
  const learner = (name: string) =>
    courses.main.getByRole(isMobile ? 'listitem' : 'row').filter({ hasText: name });
  const dialog = page.getByRole('dialog', { name: 'Scores of Grace Mbeki' });

  await test.step('one score is in the list, with its verdict in words', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.packaged}`);
    const said = isMobile ? 'Score: 85%, passed' : 'Passed';
    await expect(learner('Grace Mbeki')).toContainText(said);
    await expect(courses.main.getByText(/17 points so far/).filter({ visible: true })).toHaveCount(
      1,
    );
    await expect(courses.main.getByText(/failed/i).filter({ visible: true })).toHaveCount(2);
    await fitsEverySize(page, async () => {
      await expect(courses.main.getByText('6 learners on this page')).toBeVisible();
    });
  });

  await test.step('one score of a course of lessons names its lesson', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.manyModules}`);
    await expect(learner(LONG_NAME)).toContainText(
      isMobile ? 'Score in Safety quiz: 85%, passed' : '85% Passed Safety quiz',
    );
  });

  await test.step('several scores open as a list of lessons', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.manyModules}`);
    await learner('Grace Mbeki')
      .getByRole('button', { name: /^3 scores/ })
      .click();
    await expect(dialog.getByRole('row')).toHaveCount(4);
    await expect(dialog.getByRole('row', { name: /Ladder check/ })).toContainText('-25% Failed');
    await expect(dialog.getByRole('row', { name: /Final essay/ })).toContainText('105% so far');
    await fitsEverySize(page, async () => {
      await expect(dialog.getByText('Safety quiz')).toBeVisible();
    });
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
  });

  await test.step('a course nobody was tested in says nothing of scores', async () => {
    await courses.open(`${REPORT_PATH}/${COURSES.link}`);
    await expect(learner('Grace Mbeki')).toBeVisible();
    await expect(courses.main.getByText('Score', { exact: false })).toHaveCount(0);
  });

  await test.step('the person’s own page has them beside each course', async () => {
    await people.openPerson(FIXTURES.plain);
    const list = people.main.getByRole('list', { name: 'Courses' });
    await expect(list.getByRole('listitem').filter({ hasText: 'Working at height' })).toContainText(
      'Score: 85%, passed',
    );
    await expect(list.getByText(/Score/)).toHaveCount(1);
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
