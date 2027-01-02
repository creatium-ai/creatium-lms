import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { FROM_FILE, MOODLE_BACKUP, MOODLE_QUIZZES } from '../../../mock-api/course-file';
import { CoursesPage } from '../../../pages/courses-page';
import { MoodleImportPage } from '../../../pages/moodle-import-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an author makes a draft from a Moodle backup, and sees what was left out', async ({
  page,
  signInAs,
  isMobile,
}, testInfo) => {
  const moodle = new MoodleImportPage(page);
  await signInAs('author');

  await test.step('the page is one press from a new course', async () => {
    await moodle.openFromNewCourse();
    await expect(page).toHaveTitle('Course from Moodle \u00b7 Your LMS admin');
    // A phone shows no words under the title of a page.
    const lead = moodle.main.getByText(/Learners and their results are never read/);
    await expect(lead).toBeVisible({ visible: !isMobile });
    await expectSound(page);
  });

  await test.step('another file is refused before it is sent', async () => {
    await moodle.choose('notes.mbz', Buffer.from('only words'));
    await expect(moodle.heading('notes.mbz was not added')).toBeFocused();
    await expect(moodle.main.getByText(/not the backup of a Moodle course/)).toBeVisible();
  });

  await test.step('the backup becomes a draft', async () => {
    await moodle.choose('fire.mbz', MOODLE_BACKUP);
    await expect(moodle.heading('The course is saved as a draft')).toBeFocused();
    await expect(moodle.main.getByText('Ready? (quiz), in Before a fire')).toBeVisible();
    await expect(moodle.main.getByText('The floors, in Before a fire')).toBeVisible();
    await expectSound(page);
    await page.screenshot({ path: testInfo.outputPath('moodle-made.png'), fullPage: true });
    await moodle.main.getByRole('link', { name: 'Go to the course' }).click();
    await expect(new CoursesPage(page).heading(FROM_FILE.title)).toBeVisible();
  });
});

test('a backup without one lesson says so, and leads to adding content', async ({
  page,
  signInAs,
}, testInfo) => {
  const moodle = new MoodleImportPage(page);
  await signInAs('author');
  await moodle.openFromNewCourse();
  await moodle.choose('quizzes.mbz', MOODLE_QUIZZES);

  await expect(moodle.heading('The course is saved as a draft')).toBeFocused();
  await expect(moodle.main.getByText(/^It has no lessons yet/)).toBeVisible();
  await expect(moodle.main.getByText(/then publish it/)).toHaveCount(0);
  await expectSound(page);
  await page.screenshot({ path: testInfo.outputPath('moodle-empty.png'), fullPage: true });
  await moodle.main.getByRole('link', { name: 'Add content' }).click();
  await page.waitForURL(/\/admin\/courses\/[^/]+\/content$/);
});
