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
  for (const width of isMobile ? [390] : [1440, 1280, 1024, 1440]) {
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
  await page.keyboard.type('Pick a route');
  await page.keyboard.press('Control+a');
  await tool('Bold').click();
  await expect(body.locator('strong')).toHaveText('Pick a route');
  await more.click();
  await expect(bar.getByText('3 of 3 words')).toBeVisible();
  await tool('Strikethrough').click();
  await expect(body.locator('s')).toHaveText('Pick a route');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await plus.click();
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
  await expect(body.getByRole('table')).toBeVisible();
});
