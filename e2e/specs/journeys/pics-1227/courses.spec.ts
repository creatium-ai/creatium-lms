import { expect, test } from '../../../fixtures/learner';
import { controlCourses } from '../../../helpers/courses-api';
import { noMockApi } from '../../../helpers/mock-api';
import { CLASS, COURSES, CROWD } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { seedPeople } from '../../../mock-api/people-data';
import { CoursesPage } from '../../../pages/courses-page';
import { ModulesPage } from '../../../pages/modules-page';
import { takePicture } from './take-picture';

// The third of the crowd has finished the crowded course.
const FINISHER = seedPeople().slice(-CROWD)[2]?.id;
const MODULE = 'Getting started';
const LESSON = 'What to remember';
const FILM = 'Watch how it is done';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of giving a whole category', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });
  await courses.open('/admin/courses/categories?category=Sales');
  await courses.chooseAudience('Book club');
  await expect(courses.dialog.getByText(/^\d+ courses? for \d+ (person|people)\.$/)).toBeVisible();
  await takePicture(page, 'category-1-assign');
  await courses.dialogButton('Assign').click();
  await expect(page.getByText('Book club now has Sales.')).toBeVisible();
  await expect(courses.dialog).toHaveCount(0);
  await takePicture(page, 'category-2-list');
});

test('a picture of giving a course to the people of another', async ({ page, signInAs }) => {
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
  await expect(page.getByRole('combobox', { name: 'Search courses' })).toHaveCount(0);
  await takePicture(page, 'category-3-people-of-another-course');
});

test('pictures of parts of another course', async ({ page, signInAs }) => {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  const { dialog } = courses;
  await signInAs('author');
  await modules.open(COURSES.divided);
  await courses.startItem(D.practice, 'From another course');
  await dialog.getByRole('button', { name: /^Course/ }).click();
  await page.getByRole('combobox', { name: 'Search courses' }).fill(CLASS.title);
  await expect(page.getByRole('option').first()).toContainText(CLASS.title);
  await page.getByRole('option', { name: new RegExp(`^${CLASS.title}`) }).click();
  await dialog.getByRole('checkbox', { name: MODULE }).check();
  await expect(dialog.getByRole('checkbox', { name: FILM })).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Search courses' })).toHaveCount(0);
  await takePicture(page, 'course-parts-1-choose');

  await courses.dialogButton('Add 2 lessons').click();
  await expect(dialog).toBeHidden();
  await modules.expectOutline([
    [D.basics, D.welcome, D.tour],
    [D.practice, D.lab],
    [MODULE, FILM, LESSON],
  ]);
  await takePicture(page, 'course-parts-2-added', modules.moduleRow(3));
});

test('pictures of starting a course again', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openMore();
  await expect(courses.courseAction('Start again with new people')).toBeVisible();
  await takePicture(page, 'start-again-1-menu');

  await courses.courseAction('Start again with new people').click();
  const question = page.getByRole('alertdialog');
  await expect(question.getByText(/scores and certificates are kept/)).toBeVisible();
  await takePicture(page, 'start-again-2-question');

  await question.getByRole('button', { name: 'Start again' }).click();
  await expect(courses.heading('Copy of Handling price objections')).toBeVisible();
  await expect(page.getByText(/This is the course for your new people/)).toBeVisible();
  await takePicture(page, 'start-again-3-new-course');
});

test('pictures of the skills a course supports', async ({ page, signInAs }) => {
  await signInAs('admin');
  const courses = new CoursesPage(page);
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('Details');
  const card = page.getByRole('group', { name: 'Skills', exact: true });
  await card.getByRole('button', { name: /^Skills it supports/ }).click();
  await page.getByRole('option', { name: 'Negotiation' }).click();
  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(card.getByText('Skills saved.')).toBeVisible();
  await takePicture(page, 'skill-courses-1-on-the-course', card);

  await page.goto(`/admin/people/${FINISHER}`);
  const finished = page.getByRole('list', { name: 'Courses finished for skills' });
  await expect(finished).toContainText('Data privacy');
  await takePicture(page, 'skill-courses-2-on-the-person', finished);
});

test('pictures of groups in a course', async ({ page, signInAs }) => {
  test.slow();
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  const dialog = page.getByRole('dialog');
  await courses.button('Groups').click();
  await dialog.getByRole('button', { name: 'Split evenly' }).click();
  await dialog.getByLabel('How many groups').fill('2');
  await dialog.getByRole('button', { name: 'Preview' }).click();
  await expect(dialog.getByText(/^Group 1, \d+ people$/)).toBeVisible();
  await takePicture(page, 'course-groups-1-split-evenly');

  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('button', { name: /^Group 2/ })).toBeVisible();
  await takePicture(page, 'course-groups-2-list');

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await courses.showPeopleOf('Group 1');
  await expect(courses.main.getByText('Only Group 1, a group in this course.')).toBeVisible();
  await expect(courses.learnerNames.first()).toBeVisible();
  await takePicture(page, 'course-groups-3-people-of-one-group');
});
