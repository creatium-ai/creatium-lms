import type { Locator } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { controlCourses, renameElsewhere } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { loseAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { CLASS } from '../../../mock-api/courses-data';
import { COURSES_PATH, CoursesPage } from '../../../pages/courses-page';

const SAFETY = 'Safety and compliance';

test.skip(noMockApi, 'signs in through the mock API');

test('a category gets another name, and the list and its filter follow', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });
  await courses.open();
  await expect(courses.section('Other courses')).toBeVisible();
  await expect(courses.section('Other courses').getByRole('button')).toHaveCount(0);
  if (isMobile) {
    await expectTouchTarget(courses.button('Rename Sales'), 'rename');
  }
  await courses.button('Rename Sales').click();
  await expect(courses.dialogField('Name')).toBeFocused();
  await expect(courses.dialog.getByText(/^This changes \d+ courses/)).toBeVisible();
  await courses.dialogField('Name').fill('Field sales');
  await expectSound(page);
  await courses.dialogField('Name').press('Enter');

  const said = courses.main.getByText(/^Sales is now Field sales\. \d+ courses changed\.$/);
  await expect(said).toBeInViewport();
  await expect(courses.section('Field sales')).toBeVisible();
  await expect(courses.section('Sales')).toHaveCount(0);
  await expect(courses.button('Field sales')).toBeVisible();
  await expectSound(page);

  await courses.open(`${COURSES_PATH}?category=Sales`);
  await expect(courses.main.getByText('No courses match')).toBeVisible();
});

test('two categories become one only after it was said', async ({ page, signInAs, request }) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });
  await courses.open();
  await courses.button('Rename Leadership').click();
  await courses.dialogField('Name').fill('sales');
  await expect(
    courses.dialog.getByText(
      /^Sales is in use\. Its \d+ courses and these \d+ become one category\.$/,
    ),
  ).toBeVisible();
  await expect(courses.dialogButton('Rename')).toHaveCount(0);
  await expectSound(page);
  await courses.dialogButton('Merge').click();
  await expect(courses.main.getByText(/^Leadership is now part of Sales\./)).toBeVisible();
  await expect(courses.section('Leadership')).toHaveCount(0);
  await expect(courses.section('Sales')).toBeVisible();
});

test('a name typed with two spaces is the category that looks the same', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });
  await courses.open();
  await courses.button('Rename Leadership').click();
  await courses.dialogField('Name').fill('Safety  and compliance');
  await expect(courses.dialog.getByText(/^Safety and compliance is in use\./)).toBeVisible();
  await courses.dialogButton('Merge').click();
  await expect(
    courses.main.getByText(/^Leadership is now part of Safety and compliance\./),
  ).toBeVisible();
});

test('a name taken after the dialog opened is asked about, and a category that is gone is said', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await controlCourses(request, token, { op: 'file' });
  await courses.open();
  await courses.button('Rename Sales').click();
  await expect(courses.dialog.getByText(/^This changes/)).toBeVisible();
  await renameElsewhere(request, token, { from: SAFETY, to: 'Growth' });
  await courses.dialogField('Name').fill('Growth');
  await courses.dialogButton('Rename').click();
  await expect(courses.dialog.getByText(/^Growth is in use\./)).toBeVisible();
  await expect(courses.dialogField('Name')).toHaveValue('Growth');

  await renameElsewhere(request, token, { from: 'Sales', to: 'Field sales' });
  await courses.dialogButton('Merge').click();
  await expect(courses.main.getByText(/^No course is in Sales any more\./)).toBeInViewport();
  await expect(courses.section('Field sales')).toBeVisible();
});

test('a rename pressed again after a lost answer is not put on somebody else', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });
  await courses.open();
  await courses.button('Rename Leadership').click();
  await expect(courses.dialog.getByText(/^This changes/)).toBeVisible();
  await courses.dialogField('Name').fill('Coaching');
  const answerAgain = await loseAnswers(page, COURSES_PATH);
  // The rename and then the drawing anew of the list: both are answered by a page of their own.
  let posts = 0;
  const redrawn = page.waitForResponse(
    (response) => response.request().method() === 'POST' && ++posts === 2,
  );
  await courses.dialogButton('Rename').click();
  await expect(courses.dialog.getByText(/could not be reached/)).toBeVisible();
  await (await redrawn).finished();
  await answerAgain();

  await courses.dialogButton('Rename').click();
  await expect(courses.main.getByText('Leadership is now Coaching.')).toBeInViewport();
  await expect(courses.section('Coaching')).toBeVisible();
  await expectSound(page);
});

test('a course form that was open keeps its course under the new name', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await controlCourses(request, token, { op: 'file' });
  await courses.open(`${COURSES_PATH}/${CLASS.id}/edit`);
  await renameElsewhere(request, token, { from: 'Sales', to: 'Field sales' });
  await courses.field('Course name').fill('Discovery calls again');
  await courses.button('Save changes').click();
  await expect(courses.heading('Discovery calls again')).toBeVisible();
  await courses.open();
  await expect(courses.section('Field sales')).toBeVisible();
  await expect(courses.section('Sales')).toHaveCount(0);
});

test('saving again after a lost answer asks, when the category it chose was renamed since', async ({
  page,
  signInAs,
  request,
}) => {
  const courses = new CoursesPage(page);
  const token = await signInAs('admin');
  await controlCourses(request, token, { op: 'file' });
  const edit = `${COURSES_PATH}/${CLASS.id}/edit`;
  await courses.open(edit);
  await courses.button('Leadership').click();
  const answerAgain = await loseAnswers(page, edit);
  await courses.button('Save changes').click();
  await expect(courses.main.getByText(/could not be reached/)).toBeVisible();
  await answerAgain();
  await renameElsewhere(request, token, { from: 'Leadership', to: 'Coaching' });

  await courses.button('Save changes').click();
  await expect(courses.main.getByText(/^This course is in “Coaching” now/)).toBeVisible();
  await expect(courses.button('Coaching')).toHaveAttribute('aria-pressed', 'true');
  await expectSound(page);
  await courses.button('Save changes').click();
  await expect(courses.heading(CLASS.title)).toBeVisible();
  await courses.open();
  await expect(courses.section('Coaching')).toBeVisible();
  await expect(courses.section('Leadership')).toHaveCount(0);
});

test('the headings and the dialog fit every size', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.slow();
  const courses = new CoursesPage(page);
  await controlCourses(request, await signInAs('admin'), { op: 'file' });
  await courses.open();
  const top = async (what: Locator) => (await what.boundingBox())?.y ?? Number.NaN;
  await atEverySize(page, async () => {
    await expect(courses.button(`Rename ${SAFETY}`)).toBeVisible();
    // "Rename" goes under the name when there is no room, and "See all" stays beside it.
    const seeAll = await top(courses.link(`See all: ${SAFETY}`));
    const name = await courses.main.getByRole('heading', { name: SAFETY }).boundingBox();
    expect(seeAll).toBeLessThan((name?.y ?? 0) + (name?.height ?? 0));
  });
  await courses.button(`Rename ${SAFETY}`).click();
  await courses.dialogField('Name').fill('Sales');
  await atEverySize(page, async () => {
    await expect(courses.dialog.getByText(/^Sales is in use\./)).toBeInViewport();
    await expect(courses.dialogButton('Merge')).toBeInViewport();
  });
});
