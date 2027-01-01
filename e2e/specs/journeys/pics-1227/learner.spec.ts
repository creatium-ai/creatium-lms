import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { openRow } from '../../../helpers/open-row';
import { COURSE_IDS } from '../../../mock-api/courses';
import { itemId, MODULE_COURSES } from '../../../mock-api/module-courses';
import { SKILL_IDS } from '../../../mock-api/profiles';
import { LearnerPage } from '../../../pages/learner-page';
import { takePicture } from './take-picture';

const LOOKS = [
  { look: 'atlas', theme: 'atlas' },
  { look: 'room', theme: 'studio' },
] as const;
const NOTICES = 'Emails and alerts';
const LESSON = `/courses/${MODULE_COURSES.onboarding}/items/${itemId('onboarding', 1)}`;
const FIRST = 'Ask what changed since the last call before offering a price.';
const SECOND = 'Try this with the next new customer.';

const field = (page: Page) => page.getByRole('textbox', { name: 'Your note' });
const openNotes = (page: Page) =>
  page.getByRole('main').getByText('Notes', { exact: true }).click();
const saved = (page: Page) => expect(page.getByText('Saved', { exact: true })).toBeVisible();

test.skip(noMockApi, 'signs in through the mock API');

for (const { look, theme } of LOOKS) {
  test.describe(look, () => {
    test.beforeEach(async ({ request, signInAs }) => {
      await pickTheme(request, await signInAs('it-admin'), theme);
    });

    test('pictures of the notices a person gets', async ({ page, signInAs }) => {
      await signInAs('learner');
      await page.goto('/settings');
      await openRow(page, NOTICES, theme);
      const card = page.getByRole('region', { name: NOTICES });
      const due = card.getByRole('switch', { name: 'Email me about due dates' });
      await expect(due).toBeChecked();
      await takePicture(page, `notices-1-all-on-${look}`, card);
      await due.click();
      await expect(due).not.toBeChecked();
      await expect(due).toBeEnabled();
      await takePicture(page, `notices-2-one-off-${look}`, card);
    });

    test('pictures of notes beside a lesson, and of all notes', async ({ page, signInAs }) => {
      await signInAs('modules-learner');
      await page.goto(LESSON);
      await openNotes(page);
      await field(page).fill(FIRST);
      await saved(page);
      await page.getByRole('button', { name: 'New note' }).click();
      // The field of the first note gives way to an empty one.
      await expect(field(page)).toHaveValue('');
      await field(page).fill(SECOND);
      await saved(page);
      await expect(page.getByText(FIRST)).toBeVisible();
      await takePicture(page, `notes-1-in-a-lesson-${look}`, field(page));

      await page.goto('/learner/notes');
      await expect(page.getByText(FIRST)).toBeVisible();
      await expect(page.getByText(SECOND)).toBeVisible();
      await takePicture(page, `notes-2-all-notes-${look}`);
    });

    test('a picture of a note at a moment of a video', async ({ page, signInAs }) => {
      const learner = new LearnerPage(page);
      await signInAs('video-learner');
      await learner.openCourse(COURSE_IDS.stepladder);
      await learner.button('Play video').click();
      await learner.seekTo(40);
      await learner.pause();
      await openNotes(page);
      await field(page).fill('Keep three points of contact.');
      await expect(page.getByRole('checkbox', { name: /^At 0:4\d$/ })).toBeChecked();
      await saved(page);
      await takePicture(page, `notes-3-at-a-moment-of-a-video-${look}`, field(page));
    });

    test('a picture of the courses beside a skill', async ({ page, signInAs }) => {
      const learner = new LearnerPage(page);
      await signInAs('learner');
      await learner.open(`/skills/${SKILL_IDS.forecasting}`);
      const rows = learner.main.getByRole('list', { name: 'Courses' }).getByRole('listitem');
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText('Completed');
      await takePicture(page, `skill-courses-3-for-the-learner-${look}`);
    });
  });
}
