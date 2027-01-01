import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { classroomFor } from '../../../helpers/classroom-api';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';
import { takePicture } from './take-picture';

const REPORT = `${REPORT_PATH}/${COURSES.divided}`;
const sessionsIn = ({ main }: CoursesPage) =>
  main.getByRole('region', { name: 'Classroom sessions' });

/** Saves a made-up meeting server. The mock API calls none. */
async function connectServer(page: Page): Promise<void> {
  const main = page.getByRole('main');
  await page.goto('/admin/settings/meetings');
  await page.waitForFunction(() => document.cookie.includes('lms_shell_layout='));
  await main.getByLabel('Server address').fill('https://meet.example.org/bigbluebutton');
  await main.getByLabel('Secret', { exact: true }).fill('made-up-secret-0001');
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(main.getByRole('button', { name: 'Replace secret' })).toBeVisible();
}

test.skip(noMockApi, 'signs in through the mock API');

test('a picture of the dates of a course', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const sessions = sessionsIn(courses);
  await classroomFor(request, await signInAs('admin'), COURSES.divided);
  await courses.open(REPORT);
  await sessions.getByRole('button', { name: 'Add date' }).click();
  await courses.dialogField('Starts').fill('2090-05-04T10:00');
  await courses.dialog.getByRole('textbox', { name: 'Place', exact: true }).fill('Room 7');
  await courses.dialogButton('Add date').click();
  await expect(sessions.getByText('Room 7. 0 signed up')).toBeVisible();
  await expect(courses.dialog).toHaveCount(0);
  await sessions.getByText('Past dates').click();
  await expect(sessions.getByRole('button', { name: /Room 4/ })).toBeVisible();
  await takePicture(page, 'classroom-3-dates-of-a-course', sessions);
});

test('a picture of marking who was there', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const sessions = sessionsIn(courses);
  await classroomFor(request, await signInAs('admin'), COURSES.divided);
  await courses.open(REPORT);
  await sessions.getByText('Past dates').click();
  await sessions.getByRole('button', { name: /Room 4/ }).click();
  const ada = courses.dialog.getByRole('combobox', { name: 'Attendance of Ada Lindqvist' });
  await ada.click();
  await page.getByRole('option', { name: 'Present' }).click();
  await expect(ada).toContainText('Present');
  await expect(page.getByRole('option')).toHaveCount(0);
  await takePicture(page, 'classroom-4-who-was-there');
});

test('a picture of a connected meeting server', async ({ page, signInAs }) => {
  const main = page.getByRole('main');
  await signInAs('admin');
  await connectServer(page);
  await main.getByRole('button', { name: 'Check connection' }).click();
  await expect(main.getByText('The connection works.')).toBeVisible();
  await takePicture(page, 'online-1-meeting-server');
});

test('a picture of a date in the meeting room', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await connectServer(page);
  await classroomFor(request, token, COURSES.divided);
  await courses.open(REPORT);
  await sessionsIn(courses).getByRole('button', { name: 'Add date' }).click();
  await courses.dialogField('Starts').fill('2090-05-04T10:00');
  const inRoom = courses.dialog.getByRole('switch', { name: 'Online, in our meeting room' });
  await inRoom.click();
  await expect(inRoom).toBeChecked();
  await takePicture(page, 'online-2-date-in-the-room', inRoom);
});

test('a picture of who joined online', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  await classroomFor(request, await signInAs('admin'), COURSES.divided, true);
  await courses.open(REPORT);
  await sessionsIn(courses)
    .getByRole('button', { name: /Online\. 2 of 8/ })
    .click();
  await expect(courses.dialogButton('Join online')).toBeVisible();
  await expect(courses.dialog.getByText('Joined online')).toBeVisible();
  await takePicture(page, 'online-3-who-joined');
});
