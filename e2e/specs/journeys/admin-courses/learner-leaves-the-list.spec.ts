import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const GRACE = 'Grace Mbeki';
const OVERDUE = 'Lena Tanaka';

test.skip(noMockApi, 'signs in through the mock API');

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
