import { expect, test } from '../../../fixtures/learner';
import { handInFor } from '../../../helpers/hand-ins-api';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES, CROWD } from '../../../mock-api/courses-data';
import { seedPeople } from '../../../mock-api/people-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';
import { takePicture } from './take-picture';

const DUE = `${new Date().getUTCFullYear() + 2}-06-01`;

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of the work that waits for a trainer', async ({ page, request, signInAs }) => {
  const courses = new CoursesPage(page);
  await handInFor(request, await signInAs('admin'), COURSES.divided, true);
  await courses.open(`${REPORT_PATH}/${COURSES.divided}`);
  const note = courses.main.getByRole('button', { name: /^Li Wei/ });
  await expect(note).toContainText('2 of 2 reviews');
  await takePicture(page, 'trainer-1-work-list', note);

  await note.click();
  const reviews = courses.dialog.getByText('Reviews by other learners');
  await expect(reviews).toBeVisible();
  await takePicture(page, 'trainer-2-one-work', reviews);
});

test('picture of a file of scores before it is saved', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const { main } = courses;
  await signInAs('admin');
  await courses.open(`${REPORT_PATH}/${COURSES.crowded}/gradebook/import`);
  const email = seedPeople().slice(-CROWD)[0]?.email;
  const lines = [
    'email,lesson,score,reason',
    `${email},Safety quiz,77,Taken on paper`,
    `${email},Final test,82,Taken on paper`,
    'nobody@example.org,Safety quiz,80,Taken on paper',
  ];
  const buffer = Buffer.from(lines.join('\r\n'));
  const checked = main.getByRole('heading', { name: 'Check scores.csv' });
  // A file chosen before the page is ready is not seen.
  await expect(async () => {
    const file = { name: 'scores.csv', mimeType: 'text/csv', buffer };
    await main.locator('input[type="file"]').setInputFiles(file);
    await expect(checked).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(main.getByText('77%, now 90%')).toBeVisible();
  await takePicture(page, 'trainer-3-import-scores');
});

test('pictures of one due date for many people', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  const row = courses.learners.getByRole('checkbox', { name: /^Select (?!all)/ }).first();
  await row.check();
  const chosen = page.getByRole('region', { name: 'Selected learners' });
  await chosen.getByRole('button', { name: 'Choose everyone in this list' }).click();
  await expect(chosen).toContainText('Everyone in this list');
  await takePicture(page, 'trainer-4-everyone-chosen');

  await chosen.getByRole('button', { name: 'Change due date' }).click();
  await courses.dialog.getByLabel('Due date', { exact: true }).fill(DUE);
  await courses.dialogButton('Next').click();
  await expect(courses.dialog.getByText('60 people will have')).toBeVisible();
  await takePicture(page, 'trainer-5-due-counts');
});
