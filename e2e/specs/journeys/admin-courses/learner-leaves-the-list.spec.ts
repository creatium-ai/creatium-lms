import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { markElsewhere } from '../../../helpers/courses-api';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { CoursesPage } from '../../../pages/courses-page';

const GRACE = 'Grace Mbeki';
const OVERDUE = 'Lena Tanaka';

test.skip(noMockApi, 'signs in through the mock API');

const crowded = (status: string): string => `/admin/courses/${COURSES.crowded}?status=${status}`;

/** Fills in the mark by keyboard, up to the button that saves it. */
async function startMark(courses: CoursesPage, name: string): Promise<void> {
  await courses.learnerNames.filter({ hasText: name }).press('Enter');
  await courses.dialogButton('Mark as complete').press('Enter');
  await courses.dialog.getByLabel('Reason').fill('Attended the class on site');
}

async function markOverdue(courses: CoursesPage): Promise<void> {
  await startMark(courses, OVERDUE);
  await courses.dialogButton('Mark as complete').press('Enter');
  await expect(courses.main.getByText(`${OVERDUE} is marked as complete.`)).toBeVisible();
}

test('the keyboard stays in the list when a removed learner leaves it', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`/admin/courses/${COURSES.crowded}?status=not_finished`);
  // The heading is there before the rows are.
  await expect(courses.learnerNames.nth(1)).toBeVisible();
  const [gone, second] = await courses.learnerNames.allTextContents();
  await courses.learnerNames.first().press('Enter');
  await courses.dialogButton('Remove from course').press('Enter');
  await courses.confirm('Remove').press('Enter');
  await expect(courses.main.getByRole('status').filter({ hasText: 'was removed' })).toBeVisible();
  await expect(courses.learnerNames.first()).toHaveText(second!);
  await expect(courses.learnerNames.first()).not.toHaveText(gone!);
  await expect(courses.learnerList).toBeFocused();
  await expectSound(page);
  await page.keyboard.press('Tab');
  const { learnerList } = courses;
  // A learner can be ticked, for changes to several at once.
  const first = learnerList.getByRole('checkbox').or(learnerList.getByRole('button')).first();
  await expect(first).toBeFocused();
});

test('so it does when the last one leaves with a new due date', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`/admin/courses/${COURSES.crowded}?status=late`);
  await courses.learnerNames.filter({ hasText: OVERDUE }).press('Enter');
  await courses.dialogButton('Change dates').press('Enter');
  await courses.dialog.getByLabel('Due date', { exact: true }).fill('2990-08-02');
  await courses.dialogButton('Save').press('Enter');
  await expect(courses.main.getByText(`The dates for ${OVERDUE} are saved.`)).toBeVisible();
  await expect(courses.main.getByText('Nobody is overdue')).toBeVisible();
  await expect(courses.learnerList).toBeFocused();
  await expectSound(page);
  await page.keyboard.press('Tab');
  await expect(courses.button('Show all learners')).toBeFocused();
});

for (const status of ['not_finished', 'late']) {
  test(`so it does when a mark by hand takes the learner out of ${status}`, async ({
    page,
    signInAs,
  }) => {
    const courses = new CoursesPage(page);
    await signInAs('admin');
    await courses.open(crowded(status));
    const row = courses.learnerNames.filter({ hasText: OVERDUE });

    await startMark(courses, OVERDUE);
    await courses.dialogButton('Cancel').press('Enter');
    await expect(row).toBeFocused();

    await markOverdue(courses);
    await expect(row).toHaveCount(0);
    await expect(courses.learnerList).toBeFocused();
    await expectSound(page);
  });
}

test('so it does when a mark is taken back in the list of who finished', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(crowded('not_finished'));
  await markOverdue(courses);
  await expect(courses.learnerNames.filter({ hasText: OVERDUE })).toHaveCount(0);
  await courses.open(crowded('finished'));
  const row = courses.learnerNames.filter({ hasText: OVERDUE });
  const askToUndo = async () => {
    await row.press('Enter');
    await courses.dialogButton('Undo completion').press('Enter');
  };

  await askToUndo();
  await courses.confirm('Cancel').press('Enter');
  await expect(row).toBeFocused();

  await askToUndo();
  await courses.confirm('Undo completion').press('Enter');
  await expect(courses.main.getByText(`The completion of ${OVERDUE} is undone.`)).toBeVisible();
  await expect(row).toHaveCount(0);
  await expect(courses.learnerList).toBeFocused();
  await expectSound(page);
});

type Change = (courses: CoursesPage) => Promise<void>;
const WATCHED = `/admin/courses/${COURSES.watched}`;

/** `left`: how many rows the learner has in the list then, which is filtered or not. */
const LOST = [
  {
    what: 'the focus goes to the list when they left it',
    left: 0,
    open: 'not_finished',
    done: 'finished',
  },
  { what: 'the focus stays on a learner who stays', left: 1, open: 'all', done: 'all' },
];

for (const { what, left, open, done } of LOST) {
  /** Opens the list, does the change, and loses the answer to it. The list is then read again. */
  const loseAnswer = async (page: Page, status: string, isMarked: boolean, change: Change) => {
    const courses = new CoursesPage(page);
    const row = courses.learnerNames.filter({ hasText: GRACE });
    await courses.open(`${WATCHED}?status=${status}`);
    await courses.openTab('People');
    await loseAnswers(page, `${WATCHED}*`);
    await change(courses);
    await expect(row).toHaveCount(left);
    // On the row that stays, this is how to tell that the list was read again.
    const byHand = courses.learners.getByText('Done, by hand');
    await expect(byHand).toHaveCount(isMarked ? left : 0);
    await expect(left ? row : courses.learnerList).toBeFocused();
  };

  test(`after a mark by hand without an answer, ${what}`, async ({ page, signInAs }) => {
    await signInAs('admin');
    await loseAnswer(page, open, true, async (courses) => {
      await startMark(courses, GRACE);
      await courses.dialogButton('Mark as complete').press('Enter');
      await expect(courses.dialog.getByText(/safe to try again/)).toBeVisible();
      await courses.dialogButton('Cancel').press('Enter');
    });
  });

  test(`after taking a mark back without an answer, ${what}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const token = await signInAs('admin');
    const mark = { day: '2026-11-03', reason: 'Class on site' };
    await markElsewhere(request, token, {
      course: COURSES.watched,
      person: FIXTURES.plain,
      mark,
    });
    await loseAnswer(page, done, false, async (courses) => {
      await courses.learnerNames.filter({ hasText: GRACE }).press('Enter');
      await courses.dialogButton('Undo completion').press('Enter');
      await courses.confirm('Undo completion').press('Enter');
    });
  });
}

test('a learner who stays in the list keeps the focus', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('People');
  const grace = courses.learnerNames.filter({ hasText: GRACE });
  await grace.press('Enter');
  await courses.dialogButton('Remove from course').press('Enter');
  await courses.confirm('Remove').press('Enter');
  await expect(courses.learners.getByText('Removed')).toBeVisible();
  await expect(grace).toBeFocused();
});
