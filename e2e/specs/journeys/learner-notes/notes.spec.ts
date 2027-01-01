import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { COURSE_IDS } from '../../../mock-api/courses';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { LearnerPage } from '../../../pages/learner-page';

test.skip(noMockApi, 'signs in through the mock API');

const WORDS = 'Keep three points of contact';
// The tab that saves second is told that the note changed meanwhile.
const CHANGED = [/^HTTP 409: \S+\/me\/notes\//, /^console error: .* status of 409 /];
const LESSON = `/courses/${MODULE_COURSES.onboarding}/items/${itemId('onboarding', 1)}`;

const openNotes = (page: Page) =>
  page.getByRole('main').getByText('Notes', { exact: true }).click();
const field = (page: Page) => page.getByRole('textbox', { name: 'Your note' });
const saved = (page: Page) => expect(page.getByText('Saved', { exact: true })).toBeVisible();

test('a learner notes a moment of a video, and finds it among all their notes', async ({
  page,
  signInAs,
}) => {
  const learner = new LearnerPage(page);
  await signInAs('video-learner');
  await learner.openCourse(COURSE_IDS.stepladder);
  await learner.button('Play video').click();
  await learner.seekTo(40);
  await learner.pause();
  await openNotes(page);
  await field(page).fill(WORDS);
  await expect(page.getByRole('checkbox', { name: /^At 0:4\d$/ })).toBeChecked();
  await saved(page);
  await learner.button('New note').click();
  await learner.seekTo(5);
  await learner.button(/^Go to 0:4\d in the video$/).click();
  await expect.poll(() => learner.position()).toBeGreaterThanOrEqual(40);
  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'My notes' }).click();
  await expect(page).toHaveURL(/\/learner\/notes$/);
  await page.getByPlaceholder('Search my notes').fill('points');
  await expect(page.getByText(WORDS)).toBeVisible();
  await expectNoA11yViolations(page);
  await learner.button('Delete').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No notes yet.', { exact: false })).toBeVisible();
});

test('two tabs never lose words: the second one shows both', async ({
  pageExpecting,
  signInAs,
}) => {
  const page = await pageExpecting(CHANGED);
  await signInAs('modules-learner');
  await page.goto(LESSON);
  await openNotes(page);
  await field(page).fill('First words');
  await saved(page);
  const other = await page.context().newPage();
  await other.goto('/learner/notes');
  await other.getByRole('button', { name: 'Edit' }).click();
  await field(other).fill('Words of the other tab');
  await saved(other);

  await field(page).fill('Words of this tab');
  await expect(page.getByText('Words of the other tab')).toBeVisible();
  await page.getByRole('button', { name: 'Keep both' }).click();
  await saved(page);
  await expect(field(page)).toHaveValue('Words of the other tab\n\nWords of this tab');
});

for (const theme of ['atlas', 'paper', 'studio'] as const) {
  test(`notes open with one press in ${theme}, and cover nothing`, async ({
    page,
    signInAs,
    request,
  }) => {
    await pickTheme(request, await signInAs('it-admin'), theme);
    await signInAs('modules-learner');
    await page.goto(LESSON);
    const notes = page.getByRole('main').getByText('Notes', { exact: true });
    await expectTouchTarget(notes, 'Notes');
    await notes.click();
    await field(page).fill('One note');
    await saved(page);
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
  });
}
