import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { atSize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { cutScripts, loseActions, loseScripts } from '../../../helpers/old-page';
import { GOOGLE_URL } from '../../../helpers/ports';
import { SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { CoursesPage } from '../../../pages/courses-page';
import { UpdateNotice } from '../../../pages/update-notice';

const COURSE = '/admin/courses/33333333-3333-4333-8333-333333333301';
const TYPED = 'Typed before the update';
const WIDTHS: readonly number[] = [390, 768, 1440];
const SHOWN_AT = SIZES.filter(({ width }) => WIDTHS.includes(width));

test.skip(noMockApi, 'signs in through the mock API');

/** Gone once the page is loaded anew, which must never happen by itself. */
const mark = (page: Page) => page.evaluate(() => void Object.assign(window, { sameLoad: true }));
const isSameLoad = (page: Page) => page.evaluate(() => 'sameLoad' in window);

async function expectClearOf(bar: Locator, other: Locator): Promise<void> {
  const [above, below] = await Promise.all([bar.boundingBox(), other.boundingBox()]);
  expect(below!.y, 'the top of what stands under the bar').toBeGreaterThanOrEqual(
    above!.y + above!.height - 0.5,
  );
}

test('a form keeps what was typed, and says that it was not saved', async ({ page, signInAs }) => {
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
      await expectClearOf(notice.bar, courses.field('Course name'));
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

test('an open dialog stands under the bar, whole', async ({ page, signInAs }) => {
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
      await expectClearOf(notice.bar, dialog);
      await expect(dialog.getByRole('button', { name: 'Send invites' })).toBeInViewport({
        ratio: 1,
      });
    });
  }
  expect(await isSameLoad(page)).toBe(true);
  await notice.reload.click();
  await expect(notice.bar).toHaveCount(0);
});

test('nothing reloads by itself where the page reads itself again', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const notice = new UpdateNotice(page);
  await signInAs('admin');
  await page.goto(COURSE);
  await courses.button('Enroll people').click();
  await courses.person('Aiko Eze').check();
  await loseActions(page);
  await mark(page);
  await courses.dialog.getByRole('button', { name: /^Enroll 1 person/ }).click();
  await expect(notice.words).toBeVisible();
  await notice.close();
  await expect(notice.bar).toBeVisible();
  expect(await isSameLoad(page)).toBe(true);
});

test('a script that is gone leaves the unfinished course, and says the same', async ({
  page,
  signInAs,
}) => {
  const courses = new CoursesPage(page);
  const notice = new UpdateNotice(page);
  await signInAs('author');
  await page.goto('/admin/courses/new');
  await courses.field('Course name').fill(TYPED);
  await courses.button('Next: add content').click();
  await courses.askForItem();

  await test.step('no connection: it can be tried again, and then opens', async () => {
    const restore = await cutScripts(page);
    await courses.tile('Page').click();
    const lost = page.getByRole('dialog', { name: 'The page editor did not open' });
    await expect(lost).toBeVisible();
    await expect(notice.question).toHaveCount(0);
    await lost.getByRole('button', { name: 'Try again' }).click();
    await expect(lost).toBeVisible();
    await restore();
    await lost.getByRole('button', { name: 'Go back' }).click();
    await expect(courses.heading('What comes first?')).toBeVisible();
  });

  await test.step('an update: the course stays, and nothing loops', async () => {
    const restore = await loseScripts(page);
    await courses.askForItem();
    await courses.tile('Page').click();
    await expect(notice.words).toBeVisible();
    await notice.close();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(courses.heading('What comes first?')).toBeVisible();
    await expect(notice.bar).toBeVisible();
    await expectSound(page);
    await restore();
  });

  await test.step('it is back after the reload', async () => {
    await notice.reload.click();
    await expect(page.getByText('Your unfinished course is back as you left it.')).toBeVisible();
    await courses.askForItem();
    await courses.tile('Page').click();
    await expect(page.locator('[contenteditable=true]').first()).toBeVisible();
  });
});

test.describe('a learner', () => {
  test.use({ baseURL: GOOGLE_URL });

  test('is told the same', async ({ page, signInAs }) => {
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
