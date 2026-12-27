import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/old-page';
import { atSize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { askInVain, cutScripts, loseScripts, SHOWN_AT } from '../../../helpers/old-page';
import { expectSound } from '../../../helpers/sound';
import { CoursesPage } from '../../../pages/courses-page';
import { UpdateNotice } from '../../../pages/update-notice';

const TYPED = 'Typed before the update';
const editor = (page: Page) => page.locator('[contenteditable=true]').first();

test.skip(noMockApi, 'signs in through the mock API');

test.describe('a new course, when the page editor does not open', () => {
  test.beforeEach(async ({ oldPage: page, signInAs }) => {
    const courses = new CoursesPage(page);
    await signInAs('author');
    await courses.startCourse(TYPED);
    await courses.askForItem();
  });

  test('no connection: it can be tried again', async ({ oldPage: page }) => {
    const lost = page.getByRole('dialog', { name: 'The page editor did not open' });
    const restore = await cutScripts(page);
    await new CoursesPage(page).tile('Page').click();
    await expect(lost).toBeVisible();
    await expectSound(page);
    await expect(new UpdateNotice(page).question).toHaveCount(0);
    await restore();
    await lost.getByRole('button', { name: 'Try again' }).click();
    await expect(editor(page)).toBeVisible();
  });

  test('its script is gone: the course stays, and the notice says why', async ({
    oldPage: page,
  }) => {
    const courses = new CoursesPage(page);
    const notice = new UpdateNotice(page);
    const restore = await loseScripts(page);
    await courses.tile('Page').click();
    await expect(notice.words).toBeVisible();
    await notice.close();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(courses.heading('What comes first?')).toBeVisible();
    for (const size of SHOWN_AT) {
      // Held sideways, a phone has "Back" in that place.
      const exit = courses.button(size.name === 'phone landscape' ? 'Back' : 'Leave this course');
      await atSize(page, size, () => notice.expectJustAbove(exit));
    }
    await restore();
    await notice.reload.click();
    await expect(page.getByText('Your unfinished course is back as you left it.')).toBeVisible();
    await courses.askForItem();
    await courses.tile('Page').click();
    await expect(editor(page)).toBeVisible();
  });
});

test('the open page editor stands under the bar', async ({ oldPage: page, signInAs }) => {
  const courses = new CoursesPage(page);
  const notice = new UpdateNotice(page);
  await signInAs('author');
  await courses.startCourse(TYPED);
  await courses.startItem(undefined, 'Page');
  await editor(page).click();
  await askInVain(page);
  await expect(notice.words).toBeVisible();
  await notice.close();
  await expect(editor(page)).toBeFocused();
  for (const size of SHOWN_AT) {
    await atSize(page, size, () =>
      notice.expectJustAbove(page.getByRole('button', { name: 'Done', exact: true })),
    );
  }
});
