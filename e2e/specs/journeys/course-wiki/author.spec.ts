import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';
import { PageWriter } from '../../../pages/page-writer';

test.skip(noMockApi, 'signs in through the mock API');

test('an author starts the wiki of a course, and goes on with it', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  const writer = new PageWriter(page);
  await signInAs('author');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Course wiki' });
  await expectSound(page);
  await card.getByRole('button', { name: 'Write' }).click();

  await expect(writer.title).toHaveValue('Course wiki');
  await expect(writer.title).not.toBeEditable();
  await writer.words.click();
  await page.keyboard.type('Refunds take 30 days.');
  await expect(writer.note).toHaveText('Saved');
  await writer.done();
  await expect(writer.screen).toHaveCount(0);
  await expect(card.getByText(/^Changed/)).toBeVisible();

  await card.getByRole('button', { name: 'Edit' }).click();
  await expect(writer.words).toHaveText('Refunds take 30 days.');
});
