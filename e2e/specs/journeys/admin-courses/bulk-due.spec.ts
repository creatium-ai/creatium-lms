import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const DAY = `${new Date().getUTCFullYear() + 2}-06-01`;

test.skip(noMockApi, 'signs in through the mock API');

test('everyone the list holds gets another due date, counted before it is saved', async ({
  page,
  request,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  const chosen = page.getByRole('region', { name: 'Selected learners' });

  await test.step('some rows are chosen, and then everyone', async () => {
    await courses.learners
      .getByRole('checkbox', { name: /^Select (?!all)/ })
      .first()
      .check();
    await expect(chosen).toContainText('1 selected');
    await chosen.getByRole('button', { name: 'Choose everyone in this list' }).click();
    await expect(chosen).toContainText('Everyone in this list');
    await expectSound(page);
  });

  await test.step('the counts come first, and nothing is saved yet', async () => {
    await chosen.getByRole('button', { name: 'Change due date' }).click();
    await courses.dialog.getByLabel('Due date', { exact: true }).fill(DAY);
    await courses.dialogButton('Next').click();
    await expect(courses.dialog.getByText('60 people will have')).toBeVisible();
    await expect(courses.dialog.getByText('60 completed the course')).toBeVisible();
    await expectSound(page);
    const sent = await courseRequests(request, token);
    expect(sent).not.toContain(`POST /courses/${COURSES.crowded}/due-dates`);
  });

  await test.step('all of them are saved together', async () => {
    await courses.dialogButton('Change 60 due dates').click();
    await expect(courses.main.getByText(/^The due date of 60 people is /)).toBeVisible();
    await expect(chosen).toHaveCount(0);
  });
});
