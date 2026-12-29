import { expect, test } from '../../../fixtures/test';
import { markElsewhere } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { CoursesPage } from '../../../pages/courses-page';

const GRACE = 'Grace Mbeki';
const MINE = 'Attended the class on site';

test.skip(noMockApi, 'signs in through the mock API');

test('a mark that somebody else made meanwhile is shown, and never lost unseen', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('People');
  const reason = courses.dialog.getByLabel('Reason');
  const elsewhere = (day: string, why: string) =>
    markElsewhere(request, token, {
      course: COURSES.watched,
      person: FIXTURES.plain,
      mark: { day, reason: why },
    });

  await test.step('the mark is refused, with what was typed kept', async () => {
    await courses.openLearner(GRACE);
    await courses.dialogButton('Mark as complete').click();
    await reason.fill(MINE);
    await elsewhere('2026-11-03', 'Class on site');
    await courses.dialogButton('Mark as complete').click();
    await expect(courses.dialog.getByText(/for 3 Nov 2026: “Class on site”/)).toBeVisible();
    await expect(reason).toHaveValue(MINE);
    await expectSound(page);
  });

  await test.step('a second press goes over the mark that was shown', async () => {
    await courses.dialogButton('Mark as complete').click();
    await expect(courses.main.getByText(`${GRACE} is marked as complete.`)).toBeVisible();
    await expect(await courses.openLearner(GRACE)).toContainText(MINE);
  });

  await test.step('undoing leaves a mark that was made anew', async () => {
    await courses.dialogButton('Undo completion').click();
    await elsewhere('2026-11-04', 'Signed the list');
    await courses.confirm('Undo completion').click();
    await expect(courses.main.getByText(/Nothing was undone/)).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expectSound(page);
    await expect(await courses.openLearner(GRACE)).toContainText('Signed the list');
  });
});
