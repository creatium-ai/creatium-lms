import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CLASS } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const REASON = 'Attended the class on site';
const FIRST = 'Watch how it is done';

test.skip(noMockApi, 'signs in through the mock API');

test('one lesson is marked as complete with a reason, and that is undone', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.open(`/admin/courses/${CLASS.id}?status=not_started`);
  await courses.openTab('People');
  await courses.learnerNames.first().click();
  await courses.dialogButton('Show lesson history').click();

  await test.step('without a reason nothing is sent', async () => {
    await courses.dialogButton(`Mark as complete: ${FIRST}`).click();
    const form = courses.dialog.getByRole('group', { name: `Mark as complete: ${FIRST}` });
    await form.getByRole('button', { name: 'Mark as complete' }).click();
    await expect(form.getByText('Say why, in one line.')).toBeVisible();
    await expectSound(page);
    await form.getByLabel('Reason').fill(REASON);
    await form.getByRole('button', { name: 'Mark as complete' }).click();
  });

  await test.step('the lesson says who marked it and why', async () => {
    await expect(courses.dialog.getByText(`“${FIRST}” is marked as complete.`)).toBeVisible();
    await expect(courses.dialog.getByText(/^Marked complete by Priya Shah, /)).toBeVisible();
    await expect(courses.dialog.getByText(`Reason: ${REASON}`)).toBeVisible();
    await expectSound(page);
  });

  await test.step('undoing it asks first', async () => {
    await courses.dialogButton(`Undo: ${FIRST}`).click();
    await expect(page.getByRole('alertdialog')).toContainText('only the completion by hand');
    await courses.confirm('Undo').click();
    await expect(courses.dialog.getByText(`The completion of “${FIRST}” is undone.`)).toBeVisible();
    await expect(courses.dialogButton(`Mark as complete: ${FIRST}`)).toBeVisible();
  });

  const sent = (await courseRequests(request, token)).filter((line) => line.includes('/lessons/'));
  expect(sent.filter((line) => !line.startsWith('GET')).map((line) => line.split(' ')[0])).toEqual([
    'PUT',
    'DELETE',
  ]);
});
