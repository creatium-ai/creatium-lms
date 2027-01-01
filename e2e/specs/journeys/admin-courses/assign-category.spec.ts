import { expect, test } from '../../../fixtures/test';
import { controlCourses } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin gives a whole category to a group, and takes it back', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });

  await test.step('the page says how much it is before it is saved', async () => {
    await courses.open('/admin/courses/categories?category=Sales');
    await courses.chooseAudience('Book club');
    await expect(
      courses.dialog.getByText(/^\d+ courses? for \d+ (person|people)\.$/),
    ).toBeVisible();
    await expectSound(page);
    await courses.dialogButton('Assign').click();
    await expect(page.getByText('Book club now has Sales.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Categories and who gets them' })).toContainText(
      'Book club',
    );
    await expectSound(page);
  });

  await test.step('it goes only after a question', async () => {
    await page.getByRole('button', { name: 'Remove Sales from Book club' }).click();
    await courses.confirm('Remove').click();
    await expect(page.getByText('Book club no longer has Sales.')).toBeVisible();
    await expect(page.getByText('No category is assigned yet.')).toBeVisible();
  });
});

test('an admin gives a course to whoever is enrolled in another one', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await courses.assigned.getByRole('button', { name: 'Assign', exact: true }).click();
  await courses.dialog.getByRole('radio', { name: 'People enrolled in a course' }).click();
  await courses.dialog.getByRole('button', { name: /^The course they are in/ }).click();
  await page.getByRole('combobox', { name: 'Search courses' }).fill('Data privacy');
  await expect(page.getByRole('option').first()).toContainText('Data privacy');
  await page.getByRole('option', { name: 'Data privacy' }).click();
  await expect(courses.dialog.getByText(/are enrolled in Data privacy\./)).toBeVisible();
  await expectSound(page);
  await courses.dialogButton('Assign').click();
  await expect(
    courses.assigned.getByText('Everyone enrolled in Data privacy now gets this course.'),
  ).toBeVisible();
  await expect(courses.assigned.getByText('People enrolled in it', { exact: true })).toBeVisible();
});
