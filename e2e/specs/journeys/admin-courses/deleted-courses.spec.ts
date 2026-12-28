import { expect, test } from '../../../fixtures/test';
import { controlCourses, courseRequests } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { expectNoSharedTaps, expectTouchTarget } from '../../../helpers/targets';
import {
  DELETED_PATH,
  deletedCourse,
  DeletedCoursesPage,
} from '../../../pages/deleted-courses-page';

const FORKLIFT = 'Forklift basics';
const FIRE = 'Fire safety';

test.skip(noMockApi, 'signs in through the mock API');

test('a deleted course is found under Status and comes back as a draft', async ({
  page,
  signInAs,
  request,
}) => {
  const deleted = new DeletedCoursesPage(page);
  const token = await signInAs('admin');
  const id = await deletedCourse(request, token, FORKLIFT, { daysAgo: 1, paths: 2 });
  await deletedCourse(request, token, FIRE);
  await deleted.courses.open('/admin/courses?q=for');
  await deleted.courses.filter('Status').click();
  await deleted.courses.option('Deleted').click();

  await test.step('the search goes with the person, and back', async () => {
    await expect(deleted.title).toBeVisible();
    await expect(deleted.search).toHaveValue('for');
    await expect(deleted.row(FORKLIFT)).toContainText('Kept until');
    await expect(deleted.row(FIRE)).toHaveCount(0);
    const back = deleted.courses.main.getByRole('link', { name: 'Courses', exact: true });
    await expect(back).toHaveAttribute('href', '/admin/courses?q=for');
  });

  await deleted.restore(FORKLIFT).click();
  const said = deleted.said(`“${FORKLIFT}” is back as a draft.`);
  await expect(said).toContainText('It lost its place in 2 learning paths');
  await expect(deleted.row(FORKLIFT)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.textContent))
    .toContain('is back as a draft');
  await expectSound(page);
  expect((await courseRequests(request, token)).join()).toContain(
    `POST /deleted-courses/${id}/restore?deletion=`,
  );

  await deleted.courses.link('Open the course').click();
  await expect(deleted.courses.heading(FORKLIFT)).toBeVisible();
  await deleted.courses.openTab('Details');
  await expect(deleted.courses.details.getByText('Draft', { exact: true })).toBeVisible();
});

test('one can be deleted for good before its time, after a question', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const deleted = new DeletedCoursesPage(page);
  const token = await signInAs('admin');
  await deletedCourse(request, token, FORKLIFT);
  await deleted.open();
  if (isMobile) {
    await expectTouchTarget(deleted.restore(FORKLIFT), 'Restore');
    await expectTouchTarget(deleted.deleteNow(FORKLIFT), 'Delete now');
    await expectNoSharedTaps(deleted.row(FORKLIFT).getByRole('button'));
  }
  await deleted.deleteNow(FORKLIFT).click();
  const question = page.getByRole('alertdialog', { name: `Delete ${FORKLIFT} for good?` });
  await expect(question).toContainText('This cannot be undone');
  await expect(deleted.courses.confirm('Cancel')).toBeFocused();
  await expectSound(page);

  await deleted.courses.confirm('Cancel').click();
  await expect(deleted.deleteNow(FORKLIFT)).toBeFocused();
  await deleted.deleteNow(FORKLIFT).click();
  await deleted.courses.confirm('Delete now').click();
  await expect(deleted.said(`“${FORKLIFT}” is deleted for good.`)).toBeVisible();
  await expect(deleted.courses.main.getByText('No deleted courses')).toBeVisible();
  await expectSound(page);
});

test('one that was deleted again since is not deleted for good before someone looked', async ({
  page,
  signInAs,
  request,
}) => {
  const deleted = new DeletedCoursesPage(page);
  const token = await signInAs('admin');
  const id = await deletedCourse(request, token, FORKLIFT);
  await deletedCourse(request, token, FIRE);
  await deleted.open();
  await deleted.deleteNow(FORKLIFT).click();

  const edited = 'Forklift basics, edited';
  await controlCourses(request, token, { op: 'deleted', id, daysAgo: 0, title: edited });
  await deleted.courses.confirm('Delete now').click();
  const said = deleted.courses.main.getByRole('alert');
  await expect(said).toContainText(`“${FORKLIFT}” was restored and deleted again`);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(deleted.row(edited)).toBeVisible();
  await expect(deleted.row(FORKLIFT)).toHaveCount(0);
  await expect(deleted.deleteNow(edited)).toBeFocused();
  await expectSound(page);

  await deleted.deleteNow(edited).click();
  await expect(page.getByRole('alertdialog', { name: `Delete ${edited} for good?` })).toBeVisible();
  await deleted.courses.confirm('Delete now').click();
  await expect(deleted.said(`“${edited}” is deleted for good.`)).toBeVisible();
  await expect(deleted.row(edited)).toHaveCount(0);
  await expect(deleted.row(FIRE)).toBeVisible();
});

test('one that was deleted again since comes back only as it is now', async ({
  page,
  signInAs,
  request,
}) => {
  const deleted = new DeletedCoursesPage(page);
  const token = await signInAs('admin');
  const id = await deletedCourse(request, token, FORKLIFT);
  await deleted.open();
  const edited = `${FORKLIFT}, edited`;
  await controlCourses(request, token, { op: 'deleted', id, daysAgo: 0, title: edited });
  await deleted.restore(FORKLIFT).click();
  const said = deleted.courses.main.getByRole('alert');
  await expect(said).toContainText(`“${FORKLIFT}” was not restored.`);
  await expect(deleted.row(edited)).toBeVisible();
  await expect(deleted.restore(edited)).toBeFocused();
  await expectSound(page);

  await deleted.restore(edited).click();
  await expect(deleted.said(`“${edited}” is back as a draft`)).toBeVisible();
  await expect(deleted.row(edited)).toHaveCount(0);
});

test('one that went for good meanwhile is not restored, and the page says so', async ({
  page,
  signInAs,
  request,
}) => {
  const deleted = new DeletedCoursesPage(page);
  const token = await signInAs('admin');
  const id = await deletedCourse(request, token, FORKLIFT);
  await deleted.open();
  await controlCourses(request, token, { op: 'deleted', id, daysAgo: null });
  await deleted.restore(FORKLIFT).click();
  await expect(deleted.courses.main.getByRole('alert')).toContainText(
    'This course is no longer here.',
  );
  await expectSound(page);
});

test('a search without a hit leads back to all of them', async ({ page, signInAs, request }) => {
  const deleted = new DeletedCoursesPage(page);
  const token = await signInAs('admin');
  await deletedCourse(request, token, FORKLIFT);
  await deleted.open('?q=ladder');
  await expect(deleted.courses.main.getByText('No deleted course matches')).toBeVisible();
  await expectSound(page);
  await deleted.courses.main.getByRole('link', { name: 'Clear search' }).click();
  await expect(page).toHaveURL(new RegExp(`${DELETED_PATH}$`));
  await expect(deleted.row(FORKLIFT)).toBeVisible();
});

test('the deleted courses fit every size', async ({ page, signInAs, request, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const deleted = new DeletedCoursesPage(page);
  const token = await signInAs('admin');
  const long = 'Handling difficult calls, with practice for new people in every branch';
  await deletedCourse(request, token, long);
  await deletedCourse(request, token, FORKLIFT);
  await deletedCourse(request, token, FIRE, { daysAgo: 1, paths: 1 });
  await deleted.open();
  await deleted.restore(FIRE).click();
  await expect(deleted.said('is back as a draft')).toBeVisible();
  await atEverySize(page, async () => {
    await expect(deleted.restore(long)).toBeVisible();
    await expect(deleted.deleteNow(long)).toBeVisible();
  });
});

test('one whose lessons lost their tool names them, at every size, and leads to it', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const deleted = new DeletedCoursesPage(page);
  const token = await signInAs('admin');
  const long = 'Practicecallwithacustomer'.repeat(8);
  await deletedCourse(request, token, FORKLIFT, {
    daysAgo: 1,
    lessonsWithoutTool: { titles: ['First call', long, 'Quiz'], count: 5 },
  });
  await deleted.open();
  await deleted.restore(FORKLIFT).click();
  const said = deleted.said(`“${FORKLIFT}” is back as a draft.`);
  await expect(said).toContainText(
    `The outside tool of “First call”, “${long}”, “Quiz” and 2 more lessons was removed. Choose another one for each before you publish the course.`,
  );
  const link = deleted.courses.link('Open the course');
  await atEverySize(page, async () => {
    await expect(said).toBeVisible();
    await expect(link).toBeVisible();
  });
  await link.click();
  await expect(deleted.courses.heading(FORKLIFT)).toBeVisible();
});
