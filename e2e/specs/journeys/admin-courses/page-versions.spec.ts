import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { addWrittenLesson } from '../../../helpers/written-page';
import { COURSES } from '../../../mock-api/courses-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

async function checkLayout(writer: Locator, width: number) {
  const list = writer.getByRole('navigation', { name: 'Version history' });
  const sheet = writer.locator('[data-lesson-sheet]');
  const nav = (await list.boundingBox())!;
  const paper = (await sheet.boundingBox())!;
  if (width >= 1280) {
    expect(nav.width).toBe(280);
    expect(nav.x).toBeGreaterThanOrEqual(paper.x + paper.width);
  } else {
    expect(nav.y + nav.height).toBeLessThanOrEqual(paper.y);
    expect(nav.height).toBeLessThanOrEqual(844 * 0.3 + 1);
  }
  expect(await writer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
}

async function openHistory(page: Page, file: Locator) {
  await file.click();
  await page.getByRole('menuitem', { name: 'Version history' }).click();
}

test('restores a saved version and can still read the words it replaced', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const width = isMobile ? 390 : 1280;
  await page.setViewportSize({ width, height: 844 });
  const token = await signInAs('author');
  const courseId = COURSES.divided;
  const { title } = await addWrittenLesson(page, request, {
    token,
    courseId,
    title: 'Navigation',
    text: 'The old route',
  });
  const modules = new ModulesPage(page);
  await modules.open(courseId);
  await modules.choose(modules.itemMenu(title), 'Change');
  const writer = page.getByRole('dialog', { name: 'Write a page' });
  const editor = writer.getByRole('textbox', { name: 'Page', exact: true });
  const file = writer.getByRole('button', { name: isMobile ? 'Menu' : 'File', exact: true });
  const open = () => openHistory(page, file);
  await editor.fill('The new route');
  await open();
  const list = writer.getByRole('navigation', { name: 'Version history' });
  await expect(list.getByRole('button', { name: /^Now/ })).toBeFocused();
  await list.getByRole('button').nth(1).click();
  await expect(writer.getByText('The old route')).toBeVisible();
  await checkLayout(writer, width);
  await writer.getByRole('button', { name: 'Restore this version' }).click();
  await expect(editor).toHaveText('The old route');
  await expect(file).toBeFocused();
  await open();
  await list.getByRole('button').nth(1).click();
  await expect(writer.getByText('The new route')).toBeVisible();
});
