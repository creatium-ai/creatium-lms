import { CourseWiki, LessonPage } from '@open-lms/contracts';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { COURSES } from '../../../mock-api/courses-data';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { CoursesPage } from '../../../pages/courses-page';
import { PageWriter } from '../../../pages/page-writer';

test.skip(noMockApi, 'signs in through the mock API');

const API = `http://localhost:${MOCK_API_PORT}`;
const words = (text: string) => ({
  type: 'doc' as const,
  content: [{ type: 'paragraph' as const, content: [{ type: 'text' as const, text }] }],
});

/** A wiki that was written three times, each as a version of its own. */
async function writeThrice(request: APIRequestContext, token: string) {
  const headers = { authorization: `Bearer ${token}` };
  const started = await request.post(`${API}/courses/${COURSES.link}/wiki`, { headers });
  const url = `${API}/lesson-pages/${CourseWiki.parse(await started.json()).page?.id}`;
  for (const text of ['Refunds take 30 days.', 'Refunds take 20 days.', 'Refunds take 14 days.']) {
    const { revision } = LessonPage.parse(await (await request.get(url, { headers })).json());
    const data = { revision, doc: words(text), keepPrevious: true };
    expect((await request.put(url, { headers, data })).ok()).toBe(true);
  }
}

test('an author compares an earlier version of the wiki and restores it', async ({
  page,
  signInAs,
  request,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const writer = new PageWriter(page);
  await writeThrice(request, await signInAs('author'));
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Course wiki' });
  await card.getByRole('button', { name: 'Edit' }).click();

  const open = async () => {
    await writer.button(isMobile ? 'Menu' : 'File').click();
    await page.getByRole('menuitem', { name: 'Version history' }).click();
  };
  await open();
  const list = writer.screen.getByRole('navigation', { name: 'Version history' });
  // The page as it is, the second, the first, and the empty page it began as.
  await expect(list.getByRole('button')).toHaveCount(4);
  await list.getByRole('button').nth(2).click();
  await writer.button('Show changes').click();
  const then = writer.screen.getByRole('group', { name: 'Only in this version' });
  await expect(then).toContainText('Refunds take 30 days.');
  await expect(writer.screen.getByRole('group', { name: 'Only in the page now' })).toContainText(
    'Refunds take 14 days.',
  );
  await expectSound(page);

  await writer.button('Restore this version').click();
  await expect(writer.words).toHaveText('Refunds take 30 days.');
  await open();
  await expect(list.getByRole('button')).toHaveCount(5);
});
