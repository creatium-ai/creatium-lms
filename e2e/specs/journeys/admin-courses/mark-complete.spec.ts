import { expect, test } from '../../../fixtures/test';
import { untilStill } from '../../../helpers/a11y';
import { courseRequests } from '../../../helpers/courses-api';
import { expectEqualSplit, expectRowEach } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

const GRACE = 'Grace Mbeki';
const REASON = 'Attended the class on site';

test.skip(noMockApi, 'signs in through the mock API');

test.describe('a course marked as complete by hand', () => {
  test('is marked with a day and a reason, and that is undone', async ({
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

    await test.step('undoing it leaves what they did', async () => {
      await courses.dialogButton('Undo completion').click();
      await expectSound(page);
      await courses.confirm('Undo completion').click();
      await expect(courses.main.getByText(`The completion of ${GRACE} is undone.`)).toBeVisible();
      await expect(courses.learners).toContainText('34%');
    });

    const sent = (await courseRequests(request, token)).filter((line) =>
      line.includes('/completion'),
    );
    expect(sent.map((line) => line.split(' ')[0])).toEqual(['PUT', 'DELETE']);
  });

  test('has both changes of one width over the popup, and the removal under them', async ({
    page,
    signInAs,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has every button on a line of its own');
    const courses = new CoursesPage(page);
    await signInAs('admin');
    await courses.openCourse(COURSES.watched);
    await courses.openTab('People');
    const facts = (await courses.openLearner(GRACE)).locator('dl').first();
    const changes = ['Change dates', 'Mark as complete'].map((name) => courses.dialogButton(name));
    const remove = courses.dialogButton('Remove from course');
    // The popup slides in, so each button would be measured at another height.
    await untilStill(page);
    await expectEqualSplit(facts, changes);
    await expectRowEach(facts, [changes[0]!, remove]);

    // The longest words such a button gets: then each has the whole width.
    await changes[0]!.evaluate((node) => (node.textContent = 'Change when access ends'));
    const wide = courses.dialogButton('Change when access ends');
    await expectEqualSplit(facts, [wide]);
    await expectEqualSplit(facts, [changes[1]!]);
    await expectRowEach(facts, [wide, changes[1]!, remove]);
  });

  test('is not offered to a manager', async ({ page, signInAs }) => {
    const courses = new CoursesPage(page);
    await signInAs('manager');
    await courses.open(`${REPORT_PATH}/${COURSES.watched}`);
    await courses.openLearner(GRACE);
    await expect(courses.dialogButton('Mark as complete')).toHaveCount(0);
  });
});
