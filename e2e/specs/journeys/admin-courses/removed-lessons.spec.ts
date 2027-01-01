import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { courseRequests, publishElsewhere } from '../../../helpers/courses-api';
import { atEverySize } from '../../../helpers/every-size';
import { holdAnswers } from '../../../helpers/lose-answers';
import { noMockApi } from '../../../helpers/mock-api';
import { removeLessonAndItsTool, removeManyLessons } from '../../../helpers/removed-lesson-api';
import { expectSound } from '../../../helpers/sound';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED as D } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

const REMOVED = 'Removed lessons';

test.skip(noMockApi, 'signs in through the mock API');

/** Takes lessons out of the course, saves it and goes to its page. */
async function removeLessons(page: Page, ...titles: string[]): Promise<ModulesPage> {
  const modules = new ModulesPage(page);
  const { courses } = modules;
  await modules.open(COURSES.divided);
  for (const title of titles) {
    await modules.choose(modules.itemMenu(title), 'Remove');
    await expect(page.getByRole('alertdialog')).toContainText('You can bring it back for 30 days');
    await courses.confirm('Remove').click();
  }
  await modules.next.click();
  await expect(courses.heading('Review and publish')).toBeVisible();
  await courses.openCourse(COURSES.divided);
  return modules;
}

test('a lesson that was removed comes back at the end of the last module', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const token = await signInAs('author');
  const { courses } = await removeLessons(page, D.welcome);
  await courses.button(REMOVED).click();
  await expect(courses.dialog.getByRole('listitem')).toContainText([/Kept until/]);
  await expect(courses.dialog).toContainText('What people did in it comes back too.');
  const restore = courses.dialogButton(`Restore ${D.welcome}`);
  if (isMobile) {
    await expectTouchTarget(restore, 'Restore');
  }
  await expectSound(page);

  await restore.click();
  const said = `“${D.welcome}” is back, at the end of “${D.practice}”.`;
  await expect(courses.dialog.getByRole('status')).toContainText(said);
  await expect(courses.dialog.getByRole('listitem')).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.textContent))
    .toContain('is back');
  await expectSound(page);
  expect((await courseRequests(request, token)).join()).toContain(
    `POST /courses/${COURSES.divided}/removed-items/`,
  );

  await courses.dialogButton('Done').click();
  await expect(courses.button(REMOVED)).toBeFocused();
  const curriculum = courses.main.getByRole('region', { name: 'Curriculum' });
  await curriculum.getByRole('button', { name: new RegExp(D.practice) }).click();
  await expect(curriculum.getByRole('link', { name: D.welcome })).toBeVisible();
});

test('a late restore answer leaves focus on the next lesson', async ({ page, signInAs }) => {
  await signInAs('author');
  const { courses } = await removeLessons(page, D.welcome, D.lab);
  await courses.button(REMOVED).click();
  const rows = courses.dialog.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  const next = rows.last().getByRole('button');
  const { isDone, letGo } = await holdAnswers(page, new URL(page.url()).pathname);
  try {
    await rows.first().getByRole('button').press('Enter');
    await isDone;
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
  } finally {
    letGo();
  }
  await expect(courses.dialog.getByRole('status')).toContainText('is back');
  await expect(rows).toHaveCount(1);
  await expect(next).toBeFocused();
});

test('one that someone else brought back is said to be gone from the list', async ({
  page,
  context,
  signInAs,
}) => {
  await signInAs('author');
  const { courses } = await removeLessons(page, D.lab);
  await courses.button(REMOVED).click();
  const other = new ModulesPage(await context.newPage());
  await other.courses.openCourse(COURSES.divided);
  await other.courses.button(REMOVED).click();
  await other.courses.dialogButton(`Restore ${D.lab}`).click();
  await expect(other.courses.dialog.getByRole('status')).toContainText('is back');

  await courses.dialogButton(`Restore ${D.lab}`).click();
  await expect(courses.dialog.getByRole('alert')).toContainText('no longer here');
  await expect(courses.dialog.getByRole('listitem')).toHaveCount(0);
  await expectSound(page);
});

test('one that was removed again meanwhile stays out, until the new one is chosen', async ({
  page,
  context,
  signInAs,
}) => {
  await signInAs('author');
  const { courses } = await removeLessons(page, D.lab);
  await courses.button(REMOVED).click();
  const tab = await context.newPage();
  const other = new ModulesPage(tab);
  await other.courses.openCourse(COURSES.divided);
  await other.courses.button(REMOVED).click();
  await other.courses.dialogButton(`Restore ${D.lab}`).click();
  await expect(other.courses.dialog.getByRole('status')).toContainText('is back');
  await removeLessons(tab, D.lab);

  const restore = courses.dialogButton(`Restore ${D.lab}`);
  await restore.click();
  await expect(courses.dialog.getByRole('alert')).toContainText(
    'restored and removed again since you opened this list, so it may have changed. The list is up to date now.',
  );
  await expect(courses.dialog.getByRole('listitem')).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.textContent))
    .toContain('was not restored');
  await expectSound(page);
  await restore.click();
  await expect(courses.dialog.getByRole('status')).toContainText('is back');
});

test('publishing elsewhere requires a fresh restore confirmation', async ({
  page,
  request,
  signInAs,
}) => {
  const token = await signInAs('author');
  const { courses } = await removeLessons(page, D.welcome);
  await courses.button(REMOVED).click();
  await publishElsewhere(request, token, COURSES.divided);

  await courses.dialogButton(`Restore ${D.welcome}`).click();
  await expect(courses.dialog.getByRole('alert')).toContainText('was published');
  await expect(courses.dialog.getByRole('listitem')).toHaveCount(1);
  await courses.dialogButton(`Restore to published course: ${D.welcome}`).click();
  await expect(courses.dialog.getByRole('status')).toContainText(`“${D.welcome}” is back`);
  await expect(courses.dialog.getByRole('listitem')).toHaveCount(0);
});

test('one that learners could not open stays out of a published course, with the reason', async ({
  page,
  signInAs,
  request,
}) => {
  const { courses } = new ModulesPage(page);
  const token = await signInAs('admin');
  const title = 'Quiz of the week';
  await removeLessonAndItsTool(request, token, { courseId: COURSES.divided, title });
  await courses.openCourse(COURSES.divided);
  await courses.button(REMOVED).click();
  await courses.dialogButton(`Restore to published course: ${title}`).click();
  await expect(courses.dialog.getByRole('alert')).toContainText(
    'people could not open this lesson',
  );
  await expect(courses.dialogButton(`Restore to published course: ${title}`)).toBeVisible();
  await expectSound(page);
});

test('older ones come on demand, and stay while one of them is restored', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const { courses } = new ModulesPage(page);
  const token = await signInAs('author');
  await removeManyLessons(request, token, { courseId: COURSES.divided, count: 23 });
  await courses.openCourse(COURSES.divided);
  await courses.button(REMOVED).click();
  const rows = courses.dialog.getByRole('listitem');
  await expect(rows).toHaveCount(20);
  const more = courses.dialogButton('Show more');
  if (isMobile) {
    await expectTouchTarget(more, 'Show more');
  }
  await more.scrollIntoViewIfNeeded();
  await expectSound(page);

  await more.click();
  await expect(rows).toHaveCount(23);
  await expect(more).toHaveCount(0);
  await expect(rows.nth(20).getByRole('button')).toBeFocused();
  await expectSound(page);

  // One of the first page, and the oldest of all.
  const left = await rows.getByRole('heading').allTextContents();
  for (const at of [1, 21]) {
    const [title] = left.splice(at, 1);
    await courses.dialogButton(`Restore ${title}`).click();
    await expect(courses.dialog.getByRole('status')).toContainText(`“${title}” is back`);
    await expect(rows.getByRole('heading')).toHaveText(left);
  }
  await expectSound(page);
});

test('a course with nothing removed has no such button', async ({ page, signInAs }) => {
  const { courses } = new ModulesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.divided);
  await expect(courses.link('Edit content')).toBeVisible();
  await expect(courses.button(REMOVED)).toHaveCount(0);
});

test('the removed lessons fit every size', async ({ page, signInAs, request, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const token = await signInAs('author');
  await removeManyLessons(request, token, { courseId: COURSES.divided, count: 23 });
  const { courses } = await removeLessons(page, D.welcome, D.lab);
  await atEverySize(page, async () => {
    await expect(courses.button(REMOVED)).toBeVisible();
  });
  await courses.button(REMOVED).click();
  await atEverySize(page, async () => {
    await expect(courses.dialogButton(`Restore ${D.welcome}`)).toBeVisible();
    await courses.dialogButton('Show more').scrollIntoViewIfNeeded();
    await expect(courses.dialogButton('Show more')).toBeInViewport();
  });
});
