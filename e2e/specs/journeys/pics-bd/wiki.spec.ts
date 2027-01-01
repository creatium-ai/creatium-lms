import { CourseWiki, LessonPage } from '@open-lms/contracts';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { giveWiki } from '../../../helpers/wiki-api';
import { COURSES } from '../../../mock-api/courses-data';
import { MODULE_COURSES } from '../../../mock-api/module-courses';
import { MOCK_API_PORT } from '../../../mock-api/personas';
import { CoursesPage } from '../../../pages/courses-page';
import { LearnerPage } from '../../../pages/learner-page';
import { PageWriter } from '../../../pages/page-writer';
import { LOOKS } from './looks';
import { takePicture } from './take-picture';

const API = `http://localhost:${MOCK_API_PORT}`;
const courseId = MODULE_COURSES.grown;
const NOW = 'Refunds take 14 days.';
const BEFORE = 'Refunds take 30 days.';

const docOf = (words: string) => ({
  type: 'doc' as const,
  content: [
    {
      type: 'heading' as const,
      attrs: { level: 2 as const },
      content: [{ type: 'text' as const, text: 'Common questions' }],
    },
    { type: 'paragraph' as const, content: [{ type: 'text' as const, text: words }] },
    {
      type: 'paragraph' as const,
      content: [{ type: 'text' as const, text: 'Ask your team lead when you are not sure.' }],
    },
  ],
});

test.skip(noMockApi, 'signs in through the mock API');

/** A wiki that was written twice, each as a version of its own. */
async function writeTwice(request: APIRequestContext, token: string): Promise<void> {
  const headers = { authorization: `Bearer ${token}` };
  const started = await request.post(`${API}/courses/${COURSES.link}/wiki`, { headers });
  const url = `${API}/lesson-pages/${CourseWiki.parse(await started.json()).page?.id}`;
  for (const words of [BEFORE, NOW]) {
    const { revision } = LessonPage.parse(await (await request.get(url, { headers })).json());
    const data = { revision, doc: docOf(words), keepPrevious: true };
    expect((await request.put(url, { headers, data })).ok()).toBe(true);
  }
}

test('pictures of an author who writes the wiki and compares a version', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const courses = new CoursesPage(page);
  const writer = new PageWriter(page);
  await writeTwice(request, await signInAs('author'));
  await courses.openCourse(COURSES.link);
  await courses.openTab('Details');
  const card = courses.main.getByRole('group', { name: 'Course wiki' });
  await expect(card.getByText(/^Changed/)).toBeVisible();
  await takePicture(page, 'wiki-1-card', card);

  await card.getByRole('button', { name: 'Edit' }).click();
  await expect(writer.words).toContainText(NOW);
  await takePicture(page, 'wiki-2-writing');

  await writer.button(isMobile ? 'Menu' : 'File').click();
  await page.getByRole('menuitem', { name: 'Version history' }).click();
  const list = writer.screen.getByRole('navigation', { name: 'Version history' });
  // The page as it is, the first, and the empty page it began as.
  await expect(list.getByRole('button')).toHaveCount(3);
  await list.getByRole('button').nth(1).click();
  await writer.button('Show changes').click();
  const then = writer.screen.getByRole('group', { name: 'Only in this version' });
  await expect(then).toContainText(BEFORE);
  await takePicture(page, 'wiki-3-compare', then);
});

for (const { look, theme } of LOOKS) {
  test(`picture of the wiki for a learner in ${look}`, async ({ page, request, signInAs }) => {
    const learner = new LearnerPage(page);
    await pickTheme(request, await signInAs('it-admin'), theme);
    await giveWiki(request, await signInAs('modules-learner'), { courseId, doc: docOf(NOW) });
    await learner.openFinishedCourse(courseId);
    const link = learner.main.getByRole('link', { name: 'Read the course wiki' });
    await expect(link).toBeVisible();
    await takePicture(page, `wiki-4-link-${look}`, link);
    await link.click();
    await expect(learner.main.getByText(NOW)).toBeVisible();
    await takePicture(page, `wiki-5-reading-${look}`);
  });
}
