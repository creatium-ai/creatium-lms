import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

const PLACE = '/admin/settings/course-files';
const COURSE = 'Joining the team';
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const buttonOf = (page: Page, verb: string) =>
  page.getByRole('button', { name: new RegExp(`^${verb} ${COURSE}, `) });

test('an admin turns on automatic course files, downloads one and restores it', async ({
  page,
  signInAs,
}) => {
  // One of its steps looks at every size.
  test.setTimeout(240_000);
  const courses = new CoursesPage(page);
  await signInAs('it-admin');

  await test.step('it is off, and the page says what would happen', async () => {
    await courses.open(PLACE);
    await expect(courses.heading('Course backups')).toBeVisible();
    await expect(page.getByText('No files yet')).toBeVisible();
    await expect(page.getByText(/progress and their scores are never in it/)).toBeVisible();
    await expectSound(page);
    await press(page, 'Weekly');
    await expect(page.getByText(/replaces the oldest automatic one/)).toBeVisible();
    await press(page, 'Save changes');
    await expect(page.getByText('Saved.')).toBeVisible();
  });

  await test.step('the files are listed, and can be searched', async () => {
    await courses.open(PLACE);
    await expect(page.getByText(/^Next files:/)).toBeVisible();
    await atEverySize(page, () => expectSound(page));
    await page.getByRole('searchbox', { name: 'Search course files by course' }).fill('joining');
    await expect(page).toHaveURL(/\?q=joining$/);
    await expect(buttonOf(page, 'Download')).toHaveCount(1);
  });

  await test.step('one is saved by the browser', async () => {
    const download = page.waitForEvent('download');
    await buttonOf(page, 'Download').click();
    expect((await download).suggestedFilename()).toBe('course.zip');
  });

  await test.step('the page asks before one is deleted', async () => {
    await buttonOf(page, 'Delete').click();
    const question = page.getByRole('alertdialog', { name: `Delete this file of “${COURSE}”?` });
    await expect(question.getByText(/cannot be undone/)).toBeVisible();
    await expectSound(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(buttonOf(page, 'Delete')).toBeVisible();
  });

  await test.step('one becomes a new draft, and the course stays', async () => {
    await buttonOf(page, 'Restore').click();
    const question = page.getByRole('alertdialog', { name: `Restore “${COURSE}” as a new draft?` });
    await expect(question.getByText(/No other course changes/)).toBeVisible();
    await expectSound(page);
    await question.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(page.getByText(`“${COURSE}” is there as a new draft.`)).toBeVisible();
    await page.getByRole('link', { name: 'Open the course' }).click();
    await expect(courses.heading(COURSE)).toBeVisible();
    await courses.openTab('Details');
    await expect(courses.details.getByText('Draft', { exact: true })).toBeVisible();
  });

  await test.step('one is deleted, and leaves the list', async () => {
    await courses.open(`${PLACE}?q=joining`);
    await buttonOf(page, 'Delete').click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    await expect(page.getByText(`The file of “${COURSE}” is deleted.`)).toBeVisible();
    await expect(buttonOf(page, 'Delete')).toHaveCount(0);
  });
});
