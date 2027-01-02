import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { classroomFor } from '../../../helpers/classroom-api';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { change } from '../../../helpers/learning';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

const LESSON = itemId('session', 1);
const PATH = `/courses/${MODULE_COURSES.session}/items/${LESSON}`;

test('an author adds a classroom session to a module', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'Classroom session');
  await expect(courses.dialog).toHaveAccessibleName('Add a classroom session');
  await courses.dialogButton('Add session').click();
  await expect(courses.dialog.getByText('Give a title of up to 200 characters.')).toBeVisible();

  await courses.dialogField('Title').fill('Practice day');
  await courses.dialogField('Short description').fill('Practice in small groups.');
  await expectNoA11yViolations(page);
  await courses.dialogButton('Add session').click();
  await expect(courses.dialog.getByRole('status').getByText(/Practice day/)).toBeVisible();
});

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`a learner signs up, changes, waits and is present, in ${theme}`, async ({
    page,
    signInAs,
    request,
  }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    const token = await signInAs('session-learner');
    await learner.open(PATH);
    await expect(learner.main.getByText('8 places left')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);

    await learner.button('Sign up').first().click();
    await expect(learner.main.getByText('You are signed up')).toBeVisible();
    await expect(learner.main.getByRole('link', { name: 'Join online' })).toHaveCount(0);
    await expect(learner.main.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute(
      'href',
      /\/calendar(\?|$)/,
    );
    await learner.button('Change to this date').first().click();
    await expect(learner.main.getByRole('link', { name: 'Join online' })).toBeVisible();
    await expect(learner.main.getByText('8 places left')).toBeVisible();

    await learner.button('Join the waitlist').click();
    await expect(learner.main.getByText('You are on the waitlist')).toBeVisible();
    await expect(learner.main.getByText('You are signed up')).toBeVisible();
    await expect(
      learner.main.getByText('You keep your place on the other date until this one is yours.'),
    ).toBeVisible();
    await learner.button('Leave the waitlist').click();
    await expectNoA11yViolations(page);
    await page
      .getByRole('alertdialog', { name: 'Leave the waitlist?' })
      .getByRole('button', { name: 'Leave the waitlist' })
      .click();
    await expect(learner.main.getByText('You are on the waitlist')).toHaveCount(0);
    await expect(learner.main.getByText('You are signed up')).toBeVisible();
    await change(request, token, { action: 'mark-present', itemId: LESSON });
    await learner.open(PATH);
    await expect(learner.main.getByText('You were there')).toBeVisible();
    await expect(learner.button('Sign up')).toHaveCount(0);
  });
}

test('a trainer adds a date and marks who was there', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await classroomFor(request, token, COURSES.divided);
  await courses.open(`${REPORT_PATH}/${COURSES.divided}`);
  const sessions = courses.main.getByRole('region', { name: 'Classroom sessions' });
  await expect(sessions.getByText('No dates yet.')).toBeVisible();

  await sessions.getByRole('button', { name: 'Add date' }).click();
  await courses.dialogButton('Add date').click();
  await expect(courses.dialog.getByText('Give a place or an online link.')).toBeVisible();
  await courses.dialogField('Starts').fill('2090-05-04T10:00');
  await courses.dialog.getByRole('textbox', { name: 'Place', exact: true }).fill('Room 7');
  await expectNoA11yViolations(page);
  await courses.dialogButton('Add date').click();
  await expect(sessions.getByText('Room 7. 0 signed up')).toBeVisible();

  await sessions.getByText('Past dates').click();
  await sessions.getByRole('button', { name: /Room 4/ }).click();
  const ada = courses.dialog.getByRole('combobox', { name: 'Attendance of Ada Lindqvist' });
  await ada.click();
  await page.getByRole('option', { name: 'Absent' }).click();
  await expect(ada).toContainText('Absent');
  await courses.dialogButton('Mark everyone else present').click();
  await expect(
    courses.dialog.getByRole('combobox', { name: 'Attendance of Kofi Mensah' }),
  ).toContainText('Present');
  await expect(ada).toContainText('Absent');
  await expectNoA11yViolations(page);
});
