import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { askFeedback } from '../../../helpers/survey-api';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const CHANGE = 'Change feedback';
const FEEDBACK = `/admin/courses/${COURSES.link}/feedback`;

test('an author asks for feedback on a course from its page', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await courses.main.getByRole('link', { name: CHANGE }).click();
  await expect(courses.heading('Feedback')).toBeVisible();

  await courses.main.getByRole('switch', { name: 'Ask for feedback' }).click();
  await expect(courses.main.getByRole('textbox', { name: 'Question 1' })).toHaveValue(
    'How useful was this course?',
  );
  await courses.button('Save').click();
  await expect(courses.main.getByText('Saved.')).toBeVisible();
  await expectSound(page);

  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await expect(courses.main.getByText('1 question, no names')).toBeVisible();
});

test('the questions and the answers fit every size', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  await askFeedback(request, token, { courseId: COURSES.link, state: 'answered' });
  await courses.open(FEEDBACK);
  await atEverySize(page, async () => {
    await expect(courses.button('Save')).toBeVisible();
    await expect(courses.main.getByText('4.3 of 5')).toBeVisible();
  });
});
