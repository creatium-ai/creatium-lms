import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { noMockApi } from '../../../helpers/mock-api';
import { addWrittenLesson } from '../../../helpers/written-page';
import { COURSES } from '../../../mock-api/courses-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');

const commands = [
  'Undo',
  'Redo',
  'Decrease text size',
  'Increase text size',
  'Bold',
  'Italic',
  'Underline',
  'Text color',
  'Highlight',
  'Link',
  'Embed',
  'Picture',
  'Align left',
  'Center',
  'Align right',
  'Justify',
  'Less indent',
  'Indent',
  'List',
  'Numbered list',
  'Check list',
  'Clear formatting',
  'Strikethrough',
  'Superscript',
  'Subscript',
  'Code',
  'Find and replace',
  'Special characters',
  'Check accessibility',
  'Add to the page',
  'More tools',
];

async function checkNarrowLayout(writer: Locator, bar: Locator, width: number) {
  if (width === 360 || width === 320) {
    await expect(bar.getByRole('combobox', { name: 'Text style' })).toBeVisible();
    for (const name of ['Bold', 'Italic', 'Underline']) {
      await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
    }
    expect(await writer.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  }
  if (width === 768) {
    const linePlus = writer.locator('button[aria-hidden="true"][aria-expanded][tabindex="-1"]');
    await expect(linePlus).toBeInViewport({ ratio: 1 });
  }
}

async function undoFiveTimes(page: Page, bar: Locator, body: Locator) {
  // Type outside the editor's 500 ms window for grouping adjacent changes.
  await page.keyboard.type('abcde', { delay: 600 });
  await expect(body).toHaveText('abcde');
  const more = bar.getByRole('button', { name: 'More tools' });
  await more.tap();
  const extra = bar.getByRole('group', { name: 'More tools' });
  const undo = extra.getByRole('button', { name: 'Undo', exact: true });
  for (const text of ['abcd', 'abc', 'ab', 'a', '']) {
    await undo.tap();
    await expect(body).toHaveText(text);
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(extra.getByText(text ? '1 word' : '0 words', { exact: true })).toBeVisible();
  }
  await expect(undo).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
}

test('the writing toolbar fits one row and More formats the selection', async ({
  page,
  request,
  signInAs,
  isMobile,
}) => {
  const token = await signInAs('author');
  const courseId = COURSES.divided;
  const { title } = await addWrittenLesson(page, request, {
    token,
    courseId,
    title: 'First steps',
  });
  const modules = new ModulesPage(page);
  await modules.open(courseId);
  await modules.choose(modules.itemMenu(title), 'Change');
  const writer = page.getByRole('dialog', { name: 'Write a page' });
  const bar = writer.getByRole('toolbar', { name: 'Text tools' });
  const tool = (name: string) => bar.getByRole('button', { name, exact: true });
  const more = tool('More tools');
  const plus = tool('Add to the page');
  await expect(plus).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [360, 320, 390] : [1440, 1280, 1024, 768, 1440]) {
    // A resize can put Add under the pointer left on More. Check its resting color.
    await page.mouse.move(0, 0);
    await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
    await expect
      .poll(() =>
        bar.evaluate((row) => {
          const bounds = row.getBoundingClientRect();
          const items = [...row.querySelectorAll(':scope > div > button, :scope > div > select')];
          return (
            items.every((item) => {
              const box = item.getBoundingClientRect();
              return (
                box.left >= bounds.left &&
                box.right <= bounds.right &&
                Math.abs(box.y + box.height / 2 - bounds.y - bounds.height / 2) < 1
              );
            }) &&
            items.at(-1)?.getAttribute('aria-label') === 'More tools' &&
            row.scrollWidth === row.clientWidth
          );
        }),
      )
      .toBe(true);
    await checkNarrowLayout(writer, bar, width);
    await expect(plus).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(plus).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    for (const name of commands) {
      await expect(tool(name)).toBeVisible();
    }
    for (const name of ['Zoom', 'Text style', 'Font', 'Text size', 'Line spacing']) {
      await expect(bar.getByRole('combobox', { name, exact: true })).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
  }

  const body = writer.getByRole('textbox', { name: 'Page', exact: true });
  await writer.getByRole('textbox', { name: 'Title', exact: true }).press('Enter');
  await expect(body).toBeFocused();
  if (isMobile) {
    await undoFiveTimes(page, bar, body);
    await body.focus();
  }
  await page.keyboard.type('Pick a route');
  await page.keyboard.press('Control+a');
  await tool('Bold').click();
  await expect(body.locator('strong')).toHaveText('Pick a route');
  await more.click();
  await expect(bar.getByText('3 of 3 words')).toBeVisible();
  await tool('Strikethrough').click();
  await expect(body.locator('s')).toHaveText('Pick a route');
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(bar.getByText('3 of 3 words')).toBeVisible();
  await plus.click();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(plus).toHaveAttribute('aria-expanded', 'true');
  for (const name of [
    'Picture',
    'Video',
    'Embed',
    'SCORM package',
    'Note',
    'Table',
    'Fold-out',
    'Button',
    'Quote',
    'Divider',
    'Equation',
    'Footnote',
    'Contents',
  ]) {
    await expect(writer.getByRole('option', { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await writer.getByRole('button', { name: isMobile ? 'Menu' : 'Insert', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  await writer.getByRole('button', { name: '4 columns, 2 rows' }).click();
  await expect(body.getByRole('columnheader')).toHaveCount(4);
  await expect(body.getByRole('table')).toBeVisible();
});
