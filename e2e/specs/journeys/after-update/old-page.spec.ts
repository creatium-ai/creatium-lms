import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/old-page';
import { atSize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { loseActions, readsAgain, SHOWN_AT } from '../../../helpers/old-page';
import { GOOGLE_URL } from '../../../helpers/ports';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';
import { UpdateNotice } from '../../../pages/update-notice';

const COURSE = '/admin/courses/33333333-3333-4333-8333-333333333301';
const TYPED = 'Typed before the update';

test.skip(noMockApi, 'signs in through the mock API');

/** Gone once the page is loaded anew, which must never happen by itself. */
const mark = (page: Page) => page.evaluate(() => void Object.assign(window, { sameLoad: true }));
const isSameLoad = (page: Page) => page.evaluate(() => 'sameLoad' in window);

test('a form keeps what was typed, and says that it was not saved', async ({
  oldPage: page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const notice = new UpdateNotice(page);
  await signInAs('author');
  await page.goto(`${COURSE}/edit`);
  await courses.field('Course name').fill(TYPED);
  await loseActions(page);
  await mark(page);

  await test.step('the question opens over the form', async () => {
    await courses.button('Save changes').click();
    await expect(notice.words).toBeVisible();
    await expectSound(page);
  });

  await test.step('closed, it leaves a bar in sight, and the focus where it was', async () => {
    await notice.close();
    await expect(notice.question).toHaveCount(0);
    await expect(notice.bar).toBeInViewport({ ratio: 1 });
    await expect(courses.button('Save changes')).toBeFocused();
    await expect(courses.field('Course name')).toHaveValue(TYPED);
    await expect(courses.field('Course name')).toBeEditable();
  });

  await test.step('one more press asks once more, and only once', async () => {
    await courses.button('Save changes').click();
    await expect(notice.question).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(notice.question).toHaveCount(0);
  });

  for (const size of SHOWN_AT) {
    await atSize(page, size, async () => {
      await courses.field('Course name').scrollIntoViewIfNeeded();
      await courses.field('Course name').focus();
      await notice.expectAbove(courses.field('Course name'));
      await expect(notice.bar).toBeInViewport({ ratio: 1 });
    });
  }

  await test.step('reloading is up to the person, and loads the page anew', async () => {
    expect(await isSameLoad(page)).toBe(true);
    await notice.reload.click();
    await expect(notice.bar).toHaveCount(0);
    await expect(courses.field('Course name')).not.toHaveValue(TYPED);
    expect(await isSameLoad(page)).toBe(false);
  });
});

test('an open dialog stands under the bar, whole', async ({ oldPage: page, signInAs }) => {
  const notice = new UpdateNotice(page);
  const dialog = page.getByRole('dialog', { name: 'Invite people' });
  await signInAs('admin');
  await page.goto('/admin/people');
  await page.getByRole('button', { name: 'Invite people' }).first().click();
  await dialog.getByRole('textbox', { name: 'Emails' }).fill('new.person@example.org');
  await loseActions(page);
  await mark(page);
  await dialog.getByRole('button', { name: 'Send invites' }).click();
  await expect(notice.words).toBeVisible();
  await notice.close();
  await expect(dialog).toBeVisible();
  for (const size of SHOWN_AT) {
    await atSize(page, size, async () => {
      await notice.expectAbove(dialog);
      await expect(dialog.getByRole('button', { name: 'Send invites' })).toBeInViewport({
        ratio: 1,
      });
    });
  }
  expect(await isSameLoad(page)).toBe(true);
  await notice.reload.click();
  await expect(notice.bar).toHaveCount(0);
});

test('nothing reloads by itself where the page reads itself again', async ({
  oldPage: page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const notice = new UpdateNotice(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.crowded);
  await courses.openTab('People');
  const learner = await courses.openLearner('Lena Tanaka');
  await learner.getByRole('button', { name: 'Remove from course' }).click();
  await loseActions(page);
  await mark(page);
  const reads = readsAgain(page);
  await courses.confirm('Remove').click();
  await expect(notice.words).toBeVisible();
  // The list reads itself again right after the answer, whatever it was.
  await expect(courses.confirm('Remove')).toHaveCount(0);
  expect(reads).toEqual([]);
  await notice.close();
  await expect(notice.bar).toBeVisible();
  expect(await isSameLoad(page)).toBe(true);
});

test('people who were ticked, and their date, are still there to be read', async ({
  oldPage: page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const notice = new UpdateNotice(page);
  const date = courses.dialog.getByLabel('Due date', { exact: true });
  await signInAs('admin');
  await page.goto(COURSE);
  await courses.button('Enroll people').click();
  await courses.person('Aiko Eze').check();
  await courses.person('Set a due date').check();
  await date.fill('2999-01-12');
  await loseActions(page);
  await courses.dialog.getByRole('button', { name: /^Enroll 1 person/ }).click();
  await expect(notice.words).toBeVisible();
  await notice.close();
  await expect(courses.person('Aiko Eze')).toBeChecked();
  await expect(date).toHaveValue('2999-01-12');
  await expectSound(page);
});

test.describe('a learner', () => {
  test.use({ baseURL: GOOGLE_URL });

  test('is told the same', async ({ oldPage: page, signInAs }) => {
    const notice = new UpdateNotice(page);
    await signInAs('learner');
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Disconnect Google' }).click();
    await loseActions(page);
    await mark(page);
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(notice.words).toBeVisible();
    await notice.close();
    for (const size of SHOWN_AT) {
      await atSize(page, size, async () => {
        await expect(notice.bar).toBeInViewport({ ratio: 1 });
      });
    }
    expect(await isSameLoad(page)).toBe(true);
  });
});
