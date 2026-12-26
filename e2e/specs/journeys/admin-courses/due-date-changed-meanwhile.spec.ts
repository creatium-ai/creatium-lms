import { expect, test } from '../../../fixtures/test';
import { redateElsewhere, redateRuleElsewhere } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { FIXTURES } from '../../../mock-api/people-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('a due date somebody else changed meanwhile is shown before it is saved over', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('People');
  const date = courses.dialog.getByLabel('Due date', { exact: true });
  const elsewhere = (day: string) =>
    redateElsewhere(request, token, {
      course: COURSES.watched,
      person: FIXTURES.plain,
      due: { kind: 'fixed', at: `${day}T23:59:59.000Z` },
    });

  await test.step('the save is refused, with what was typed kept', async () => {
    await courses.openLearner('Grace Mbeki');
    await courses.dialogButton('Change due date').click();
    await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
    await date.fill('2990-08-02');
    await elsewhere('2990-05-12');
    await courses.dialogButton('Save').click();
    await expect(courses.dialog.getByText(/it is 12 May 2990 now/)).toBeVisible();
    await expect(date).toHaveValue('2990-08-02');
    await expectSound(page);
  });

  await test.step('another save goes over the date that was shown', async () => {
    await courses.dialogButton('Save').click();
    await expect(courses.main.getByText('The due date for Grace Mbeki is saved.')).toBeVisible();
    await expect(courses.dialog).toHaveCount(0);
    const grace = await courses.openLearner('Grace Mbeki');
    await expect(grace.getByText('2 Aug 2990')).toBeVisible();
  });
});

test('so is the due date of a group, also as a number of days', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await courses.assigned.getByRole('button', { name: 'Assign', exact: true }).click();
  await courses.chooseAudience('Book club');
  await courses.dialogButton('Assign').click();
  await courses.assigned.getByRole('button', { name: 'Actions for Book club' }).click();
  await page.getByRole('menuitem', { name: 'Change due date' }).click();
  await courses.dialog.getByRole('checkbox', { name: 'Set a due date' }).check();
  await courses.dialog.getByLabel('Due date', { exact: true }).fill('2990-08-02');
  await redateRuleElsewhere(request, token, {
    course: COURSES.link,
    due: { kind: 'relative', days: 30 },
  });

  await courses.dialogButton('Save').click();
  await expect(
    courses.dialog.getByText(/it is now 30 days after each person gets it/),
  ).toBeVisible();
  await expectSound(page);
  await courses.dialogButton('Save').click();
  await expect(courses.assigned.getByText('Group • Due 2 Aug 2990')).toBeVisible();
});
