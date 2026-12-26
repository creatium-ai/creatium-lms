import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

const GRACE = 'Grace Mbeki';
const REASON = 'Attended the class on site';

test.skip(noMockApi, 'signs in through the mock API');

test.describe('a course marked as complete by hand', () => {
  test('is marked with a day and a reason, and the mark is taken back', async ({
    page,
    request,
    signInAs,
  }) => {
    const courses = new CoursesPage(page);
    const token = await signInAs('admin');
    await courses.openCourse(COURSES.watched);
    await courses.openTab('People');
    await expect(courses.learners).toContainText('34%');

    await test.step('without a reason nothing is sent', async () => {
      await courses.openLearner(GRACE);
      await courses.dialogButton('Mark as complete').click();
      await expect(courses.dialog).toContainText('It stays in the audit log for good.');
      await courses.dialogButton('Mark as complete').click();
      await expect(courses.dialog.getByText('Say why, in one line.')).toBeVisible();
      await expectSound(page);
    });

    await test.step('the list and the person say that it was by hand', async () => {
      await courses.dialog.getByLabel('Reason').fill(REASON);
      await courses.dialogButton('Mark as complete').click();
      await expect(courses.main.getByText(`${GRACE} is marked as complete.`)).toBeVisible();
      await expect(courses.learners).toContainText('Done, by hand');
      const about = await courses.openLearner(GRACE);
      await expect(about).toContainText('Completed by hand');
      await expect(about).toContainText(REASON);
      await expect(courses.dialogButton('Mark as complete')).toHaveCount(0);
      await expectSound(page);
    });

    await test.step('taking it back leaves what they did', async () => {
      await courses.dialogButton('Take back the mark').click();
      await expectSound(page);
      await courses.confirm('Take back the mark').click();
      await expect(courses.main.getByText(`The mark of ${GRACE} is taken back.`)).toBeVisible();
      await expect(courses.learners).toContainText('34%');
    });

    const sent = (await courseRequests(request, token)).filter((line) =>
      line.includes('/completion'),
    );
    expect(sent.map((line) => line.split(' ')[0])).toEqual(['PUT', 'DELETE']);
  });

  test('is not offered to a manager', async ({ page, signInAs }) => {
    const courses = new CoursesPage(page);
    await signInAs('manager');
    await courses.open(`${REPORT_PATH}/${COURSES.watched}`);
    await courses.openLearner(GRACE);
    await expect(courses.dialogButton('Mark as complete')).toHaveCount(0);
  });
});
