import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { controlCourses } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage, REPORT_PATH } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const REPORT = `${REPORT_PATH}/${COURSES.crowded}?course=Data+privacy`;
const OVERDUE = 'Lena Tanaka';
const DONE = 'Aiko Silva';

async function exported(page: Page, courses: CoursesPage) {
  const saved = page.waitForEvent('download');
  await courses.button('Export CSV').click();
  const file = await saved;
  const [header, ...people] = (await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n');
  return { name: file.suggestedFilename(), header, people };
}

test('the People tab shows who is overdue, and gives them as a file', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const tab = courses.main.getByRole('tab', { name: /^People/ });
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  await expect(courses.learners.getByText(DONE)).toBeVisible();
  const everyone = await tab.textContent();

  await test.step('only they are listed, and the tab still counts the whole course', async () => {
    await courses.showLearners('Overdue');
    await expect(courses.learners.getByText(DONE)).toHaveCount(0);
    await expect(courses.learnerNames).toHaveCount(1);
    await expect(courses.learners.getByText(OVERDUE)).toBeVisible();
    await expect(tab).toHaveText(everyone!);
    await expect(courses.learnerFilter).toBeFocused();
    await expectSound(page);
  });

  await test.step('the file has them and no one else', async () => {
    const { name, header, people } = await exported(page, courses);
    expect(name).toMatch(/^Overdue, Data privacy-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(header).toContain('Name');
    expect(people).toHaveLength(1);
    expect(people[0]).toContain(OVERDUE);
  });

  await test.step('a reload, or a link that was sent, opens the same people', async () => {
    await page.reload();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(courses.learnerFilter).toHaveAccessibleName('Show: Overdue');
    await expect(courses.learnerNames).toHaveCount(1);
  });
});

test('the file has everyone the filter leaves, not only this page', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(REPORT);
  await expect(courses.learnerNames).toHaveCount(50);
  const all = await exported(page, courses);
  expect(all.people.length).toBeGreaterThan(100);

  await courses.showLearners('Not done');
  await expect(courses.learners.getByText(DONE)).toHaveCount(0);
  const left = await exported(page, courses);
  await courses.showLearners('Done');
  await expect(courses.learners.getByText(OVERDUE)).toHaveCount(0);
  const done = await exported(page, courses);
  expect(left.people.length).toBeGreaterThan(0);
  expect(done.people.length).toBeGreaterThan(0);
  expect(left.people.length + done.people.length).toBeLessThanOrEqual(all.people.length);

  await courses.main.getByRole('button', { name: 'Next' }).click();
  await expect(page).toHaveURL(/status=finished.*after=/);
});

test('a filter that leaves nobody says so, and leads back to everyone', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.open(`${REPORT_PATH}/${COURSES.watched}?status=late`);
  await expect(courses.main.getByText('Nobody is overdue')).toBeVisible();
  await expect(courses.button('Export CSV')).toBeDisabled();
  await expectSound(page);
  await courses.button('Show all learners').click();
  await expect(courses.learners.getByText('Grace Mbeki')).toBeVisible();
  await expect(courses.learnerFilter).toHaveAccessibleName('Show: All learners');
});

test('a manager of one team gets a file with their own people only', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('unit-manager');
  await courses.open(REPORT);
  const { people } = await exported(page, courses);
  await expect(courses.learnerNames).toHaveCount(people.length);
  expect(people.join()).not.toContain(OVERDUE);
});

test('a file that would be too long is refused in words, and nothing is saved', async ({
  pageExpecting,
  request,
  signInAs,
}) => {
  const page = await pageExpecting([/^HTTP 400: \S+\/export/, /status of 400/]);
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'too_many' });
  await courses.open(REPORT);
  await courses.button('Export CSV').click();
  await expect(courses.main.getByRole('alert')).toHaveText(
    'One file holds up to 10,000 people. Show fewer with the filter, then export again.',
  );
  await expectSound(page);
});
