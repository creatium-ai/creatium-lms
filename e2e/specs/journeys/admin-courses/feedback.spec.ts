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

test('a change made in another tab is shown beside what the draft would change', async ({
  context,
  page,
  signInAs,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const token = await signInAs('author');
  await askFeedback(request, token, { courseId: COURSES.link, state: 'asked', withNames: true });
  const courses = new CoursesPage(page);
  await courses.open(FEEDBACK);
  const elsewhere = new CoursesPage(await context.newPage());
  await elsewhere.open(FEEDBACK);
  await elsewhere.main.getByRole('checkbox', { name: 'Show names with the answers' }).click();
  await elsewhere.button('Save').click();
  await expect(elsewhere.main.getByText('Saved.')).toBeVisible();

  await courses.main.getByRole('textbox', { name: 'Question 1' }).fill('Was this course useful?');
  await courses.button('Save').click();
  await courses.button('Review saved settings').click();
  const review = page.getByRole('alertdialog', { name: 'Review saved settings' });
  await expect(
    review.getByRole('region', { name: 'What changes' }).getByRole('listitem'),
  ).toHaveText([
    'Names are shown with new answers',
    'Question changed: “How useful was this course?” to “Was this course useful?”',
    'Answers without a name that are not shown yet are dropped',
  ]);
  await atEverySize(page, async () => {
    const saved = review.getByRole('region', { name: 'Saved now' });
    await expect(saved.getByText('Names are hidden')).toBeVisible();
    // The browser's own margins would push these apart.
    const margins = await saved
      .locator('p, ol, li')
      .evaluateAll((all) => all.map((one) => getComputedStyle(one).marginBlock));
    expect(new Set(margins)).toEqual(new Set(['0px']));
  });
  await review.getByRole('button', { name: 'Replace saved settings' }).click();
  await expect(courses.main.getByText('Saved.')).toBeVisible();
});
