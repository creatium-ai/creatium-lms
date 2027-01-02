import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

const TITLE = 'Handling price objections';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin starts a course again, and nobody can join the first one', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const joining = page.getByRole('switch', { name: 'Let people enroll themselves' });
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await joining.click();
  await courses.button('Save changes').click();
  await expect(page.getByText('Enrollment setting saved.')).toBeVisible();

  await courses.chooseCourseAction('Start again with new people');
  const question = page.getByRole('alertdialog');
  await expect(question.getByText(/scores and certificates are kept/)).toBeVisible();
  await expectSound(page);
  await question.getByRole('switch', { name: 'Stop people from joining this course' }).click();
  await question.getByRole('button', { name: 'Start again' }).click();

  await expect(courses.heading(`Copy of ${TITLE}`)).toBeVisible();
  await expect(page.getByText(/This is the course for your new people/)).toBeVisible();
  await expect(page.getByText(/It has no category/)).toBeVisible();
  await expectSound(page);

  // The first course is there as it was, and only its joining has ended.
  await courses.openCourse(COURSES.link);
  await expect(courses.heading(TITLE)).toBeVisible();
  await courses.openTab('Details');
  await expect(joining).not.toBeChecked();
});
