import { expect, test } from '../../../fixtures/learner';
import { noMockApi } from '../../../helpers/mock-api';
import { CoursesPage } from '../../../pages/courses-page';
import { takePicture } from './take-picture';

const PLACE = '/admin/settings/course-files';
const COURSE = 'Joining the team';

test.skip(noMockApi, 'signs in through the mock API');

test('pictures of the automatic course files, and of restoring one', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const { main } = courses;
  await signInAs('it-admin');
  await courses.open(PLACE);
  await expect(main.getByText('No files yet')).toBeVisible();
  await takePicture(page, 'files-1-off');

  await courses.button('Weekly').click();
  await expect(main.getByText(/replaces the oldest automatic one/)).toBeVisible();
  await takePicture(page, 'files-2-weekly');

  await courses.button('Save changes').click();
  await expect(main.getByText('Saved.')).toBeVisible();
  await courses.open(PLACE);
  await expect(main.getByText(/^Next files:/)).toBeVisible();
  const search = main.getByRole('searchbox', { name: 'Search course files by course' });
  await expect(search).toBeVisible();
  await takePicture(page, 'files-3-list', search);

  await search.fill('joining');
  await expect(page).toHaveURL(/\?q=joining$/);
  const restore = courses.button(new RegExp(`^Restore ${COURSE}, `));
  await expect(restore).toHaveCount(1);
  await takePicture(page, 'files-4-found', restore);

  await restore.click();
  const question = page.getByRole('alertdialog', { name: `Restore “${COURSE}” as a new draft?` });
  await expect(question).toBeVisible();
  await takePicture(page, 'files-5-restore-question');

  await question.getByRole('button', { name: 'Restore', exact: true }).click();
  const made = main.getByText(`“${COURSE}” is there as a new draft.`);
  await expect(made).toBeVisible();
  await expect(question).toHaveCount(0);
  await takePicture(page, 'files-6-restored', made);

  await main.getByRole('link', { name: 'Open the course' }).click();
  await expect(courses.heading(COURSE)).toBeVisible();
  await takePicture(page, 'files-7-new-draft');
});
