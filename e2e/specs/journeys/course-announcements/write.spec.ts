import { expect, test } from '../../../fixtures/test';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { announce } from '../../../helpers/announcements-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { CoursesPage } from '../../../pages/courses-page';

test.skip(noMockApi, 'signs in through the mock API');

test('an admin writes, sends, changes and deletes an announcement', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('admin');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Announcements' });
  await card.getByRole('button', { name: 'Write' }).click();

  const writing = page.getByRole('dialog', { name: 'New announcement' });
  await writing.getByRole('textbox', { name: 'Title' }).fill('New lesson');
  await writing.getByRole('textbox', { name: 'Text' }).fill('See https://example.test/new.');
  await writing.getByRole('checkbox', { name: 'Also send as a notification' }).click();
  await expectSound(page);
  await writing.getByRole('button', { name: 'Post' }).click();
  await expect(writing).toHaveCount(0);
  await expect(card.getByText('Sent to 12 people, 0 opened')).toBeVisible();
  await expect(card.getByRole('link', { name: 'https://example.test/new' })).toBeVisible();

  await card.getByRole('button', { name: 'Edit New lesson' }).click();
  const changing = page.getByRole('dialog', { name: 'Edit announcement' });
  await expect(changing.getByRole('checkbox')).toHaveCount(0);
  await changing.getByRole('textbox', { name: 'Title' }).fill('Newer lesson');
  await changing.getByRole('button', { name: 'Save' }).click();
  await expect(card.getByRole('heading', { name: 'Newer lesson' })).toBeVisible();

  await card.getByRole('button', { name: 'Delete Newer lesson' }).click();
  const asked = page.getByRole('alertdialog', { name: 'Delete this announcement?' });
  await asked.getByRole('button', { name: 'Delete' }).click();
  await expect(card.getByRole('heading', { name: 'Newer lesson' })).toHaveCount(0);
});

test('an author posts one, and is offered no notification', async ({ page, signInAs }) => {
  const courses = new CoursesPage(page);
  await signInAs('author');
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Announcements' });
  await card.getByRole('button', { name: 'Write' }).click();
  const writing = page.getByRole('dialog', { name: 'New announcement' });
  await writing.getByRole('textbox', { name: 'Title' }).fill('New lesson');
  await expect(writing.getByRole('checkbox')).toHaveCount(0);
  await writing.getByRole('textbox', { name: 'Text' }).fill('Look.');
  await writing.getByRole('button', { name: 'Post' }).click();
  await expect(card.getByRole('heading', { name: 'New lesson' })).toBeVisible();
});

test('the list fits every size', async ({ page, signInAs, request, isMobile }) => {
  test.skip(isMobile, 'sets its own sizes');
  test.setTimeout(240_000);
  const courses = new CoursesPage(page);
  const token = await signInAs('author');
  await announce(request, token, { courseId: COURSES.link, count: 12 });
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  await atEverySize(page, () => expect(courses.button('Show more')).toBeVisible());
});
