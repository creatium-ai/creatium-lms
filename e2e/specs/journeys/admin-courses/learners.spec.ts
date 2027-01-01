import { expect, test } from '../../../fixtures/test';
import { courseRequests } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

const FIRST_PAGE_CHOSEN = /^Enroll \d+ people$/;

test.skip(noMockApi, 'signs in through the mock API');

test('an admin publishes a course and enrols many people at once', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await courses.openCourse(COURSES.draft);
  await courses.publishDraft();

  await test.step('the live page leads straight to choosing people', async () => {
    await expect(courses.heading('Your course is live')).toBeVisible();
    await expect(courses.button('Copy link')).toBeVisible();
    await expectSound(page);
    await courses.button('Assign people').click();
    await expect(courses.dialog).toBeVisible();
    await expect(courses.person('Aiko Eze')).toBeVisible();
    await expectSound(page);
  });

  await test.step('everyone shown, then one more from another search', async () => {
    await courses.dialogButton('Show more people').click();
    await expect.poll(() => courses.dialog.getByRole('checkbox').count()).toBeGreaterThan(40);
    await courses.dialogButton('Choose everyone shown').click();
    await courses.dialog.getByRole('searchbox').fill('grace');
    await courses.person('Grace Mbeki').check();
    await courses.dialog.getByRole('searchbox').fill('elena');
    await expect(courses.person('Elena Petrova')).toBeDisabled();
    if (isMobile) {
      await expectTouchTarget(courses.dialogButton('Clear choices'), 'clear choices');
    }
  });

  await test.step('they are enrolled in rounds, and the page shows them', async () => {
    await courses.dialog.getByRole('button', { name: FIRST_PAGE_CHOSEN }).click();
    await expect(courses.dialog.getByText(/^\d+ people enrolled\.$/)).toBeVisible();
    await courses.dialogButton('Done').click();
    await expect(
      courses.learners
        .getByText('Grace Mbeki')
        .or(courses.main.getByRole('button', { name: 'Next' }))
        .first(),
    ).toBeVisible();
    const sent = (await courseRequests(request, token)).filter((line) => line.startsWith('PUT'));
    expect(sent.length).toBeGreaterThan(30);
    expect(new Set(sent).size, 'nobody was sent twice').toBe(sent.length);
  });
});

test('an admin removes a learner and enrols them again, with their progress kept', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('People');
  await expect(courses.learners.getByText('Grace Mbeki')).toBeVisible();
  await courses.openLearner('Grace Mbeki');
  await expectSound(page);
  await courses.dialogButton('Remove from course').click();
  await expectSound(page);
  await courses.confirm('Remove').click();
  const said = courses.main.getByRole('status').filter({ hasText: 'Grace Mbeki was removed' });
  await expect(said).toBeVisible();
  const [message, list] = [await said.boundingBox(), await courses.learners.boundingBox()];
  expect(list!.y - (message!.y + message!.height), 'room under the message').toBeGreaterThan(11);
  await expect(courses.learners.getByText('Removed')).toBeVisible();
  await courses.openLearner('Grace Mbeki');
  await courses.dialogButton('Enroll again').click();
  await expect(courses.main.getByText(/Grace Mbeki is enrolled again/)).toBeVisible();
  await expect(courses.learners).toContainText('34%');
});

test('the words about a removed learner go once "Enroll people" brings them back', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.watched);
  await courses.openTab('People');
  await courses.openLearner('Grace Mbeki');
  await courses.dialogButton('Remove from course').click();
  await courses.confirm('Remove').click();
  const said = courses.main.getByRole('status').filter({ hasText: 'Grace Mbeki was removed' });
  await expect(said).toBeVisible();
  await expect(courses.learners.getByText('Removed')).toBeVisible();

  await courses.button('Enroll people').first().click();
  const people = page.getByRole('dialog', { name: /^Enroll people in/ });
  await people.getByRole('searchbox').fill('grace');
  await people.getByRole('checkbox', { name: /Grace Mbeki/ }).check();
  await people.getByRole('button', { name: 'Enroll 1 person' }).click();
  await people.getByRole('button', { name: 'Done' }).click();
  await expect(courses.learners.getByText('Removed')).toHaveCount(0);
  await expect(said).toHaveCount(0);
});

test('a manager reads the report but cannot change anything', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('manager');
  await courses.open(REPORT_PATH);
  await expect(courses.heading('Analytics')).toBeVisible();
  await expect(courses.button('New course')).toHaveCount(0);
  await expectSound(page);

  await courses.course('Data privacy').click();
  await expect(courses.heading('Data privacy')).toBeVisible();
  await expect(courses.main.getByText('50 learners on this page')).toBeVisible();
  await expect(courses.main.getByRole('button', { name: /^(Remove|Enrol)/ })).toHaveCount(0);
  await expectSound(page);

  await courses.learnerNames.first().click();
  await expect(courses.dialog.getByText('Enrolled')).toBeVisible();
  await expect(courses.dialogButton('Close')).toBeVisible();
  await expect(courses.dialog.getByRole('button', { name: /^(Remove|Enroll|Change)/ })).toHaveCount(
    0,
  );
  await courses.dialogButton('Close').click();

  await courses.button('Next').click();
  await expect(page).toHaveURL(/after=/);
  await expect(courses.heading('Data privacy')).toBeVisible();
});
