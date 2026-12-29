import type { APIRequestContext, Locator } from '@playwright/test';
import { LessonPage } from '@open-lms/contracts';
import { expect, test } from '../../../fixtures/test';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { addWrittenLesson } from '../../../helpers/written-page';
import { COURSES } from '../../../mock-api/courses-data';
import { MOCK_API_PORT, PEOPLE } from '../../../mock-api/personas';
import { ModulesPage } from '../../../pages/modules-page';
import { PageWriter } from '../../../pages/page-writer';

test.skip(noMockApi, 'signs in through the mock API');

const oldRoute = 'Follow the river.';
const newRoute = 'Take the bridge.';
const chapters = [
  { action: 'Make a book', number: '1', title: 'River', text: oldRoute },
  { action: 'Add chapter', number: '2', title: 'Hill', text: 'Climb the hill.' },
  { action: 'Add subchapter', number: '2.1', title: 'Summit', text: 'Look for the tower.' },
] as const;

// Start a separate writing session without waiting half an hour between edits.
async function keepVersion(request: APIRequestContext, token: string, pageId: string) {
  const url = `http://localhost:${MOCK_API_PORT}/lesson-pages/${pageId}`;
  const headers = { authorization: `Bearer ${token}` };
  const { revision, doc } = LessonPage.parse(await (await request.get(url, { headers })).json());
  const response = await request.put(url, { headers, data: { revision, doc, keepPrevious: true } });
  expect(response.ok()).toBe(true);
}

async function checkLayout(writer: PageWriter, list: Locator) {
  const page = list.page();
  await expectNoHorizontalOverflow(page);
  await expect(writer.button('Restore this version')).toBeInViewport({ ratio: 1 });
  await expect(list).toBeInViewport({ ratio: 1 });
  const sheet = writer.screen.locator('[data-lesson-sheet]');
  const nav = (await list.boundingBox())!;
  const paper = (await sheet.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  if (width >= 1280) {
    expect(nav.width).toBe(280);
    expect(nav.x).toBeGreaterThanOrEqual(paper.x + paper.width);
  } else {
    expect(nav.y + nav.height).toBeLessThanOrEqual(paper.y);
    expect(nav.height).toBeLessThanOrEqual(height * 0.3 + 1);
  }
  expect(await writer.screen.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
}

async function previewPrevious(writer: PageWriter, file: Locator, text: string) {
  await file.click();
  await file.page().getByRole('menuitem', { name: 'Version history' }).click();
  const list = writer.screen.getByRole('navigation', { name: 'Version history' });
  await expect(list.getByRole('button', { name: /^Now/ })).toBeFocused();
  const previous = list.getByRole('button', { name: PEOPLE.author.displayName }).first();
  await expect(previous.getByText(PEOPLE.author.displayName)).toBeVisible();
  await expect(previous).toContainText(/\d{1,2}:\d{2}\s[AP]M/);
  await previous.click();
  await expect(writer.screen.getByText(text, { exact: true })).toBeVisible();
  await checkLayout(writer, list);
}

async function restore(writer: PageWriter, file: Locator, text: string) {
  await expect(writer.note).toHaveText('Saved');
  await previewPrevious(writer, file, text);
  await writer.button('Restore this version').click();
  await expect(writer.words).toHaveText(oldRoute);
  await expect(file).toBeFocused();
}

async function writeBook(writer: PageWriter) {
  const field = writer.screen.getByRole('textbox', { name: 'Chapter title' });
  for (const { action, title, text } of chapters) {
    await writer.button(action).click();
    await expect(field).toBeFocused();
    await field.fill(title);
    await writer.words.fill(text);
  }
  await writer.done();
  await expect(writer.screen).toHaveCount(0);
}

async function restoreBook(writer: PageWriter, file: Locator) {
  await writer.button('2 Hill').click();
  await expect(writer.words).toHaveText(chapters[1].text);
  await writer.button('Delete chapter').click();
  const prompt = file.page().getByRole('alertdialog', { name: 'Delete chapter?' });
  await prompt.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(writer.screen.getByText('Chapters (1)')).toBeVisible();
  await restore(writer, file, chapters[2].text);
  await expect(writer.screen.getByText('Chapters (3)')).toBeVisible();
  for (const { number, title, text } of chapters) {
    await writer.button(`${number} ${title}`).click();
    await expect(writer.words).toHaveText(text);
  }
}

test('an author restores a saved page and later its chapters from version history', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const width = isMobile ? 390 : 1280;
  await page.setViewportSize({ width, height: 844 });
  const token = await signInAs('author');
  const courseId = COURSES.divided;
  const { title, pageId } = await addWrittenLesson(page, request, {
    token,
    courseId,
    title: 'Navigation',
    text: oldRoute,
  });
  const modules = new ModulesPage(page);
  const writer = new PageWriter(page);
  const file = writer.button(isMobile ? 'Menu' : 'File');
  const edit = () => modules.choose(modules.itemMenu(title), 'Change');
  await keepVersion(request, token, pageId);
  await modules.open(courseId);
  await edit();
  await expect(writer.words).toHaveText(oldRoute);
  await writer.words.fill(newRoute);
  await expect(writer.words).toHaveText(newRoute);
  await restore(writer, file, oldRoute);
  await previewPrevious(writer, file, newRoute);
  await writer.button('Back to editing').click();
  await writeBook(writer);
  await keepVersion(request, token, pageId);
  await edit();
  await restoreBook(writer, file);
});
