import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { COURSES } from '../../../mock-api/courses-data';
import { DIVIDED } from '../../../mock-api/modules-data';
import { ModulesPage } from '../../../pages/modules-page';

test.skip(noMockApi, 'signs in through the mock API');
const name = 'A field guide';
const writer = (page: Page) => page.getByRole('dialog', { name: 'Write a page' });
const words = (page: Page) => writer(page).getByRole('textbox', { name: 'Page', exact: true });
const button = (page: Page, label: string) =>
  writer(page).getByRole('button', { name: label, exact: true });

async function chapter(page: Page, action: string, title: string, text: string) {
  await button(page, action).click();
  const field = writer(page).getByRole('textbox', { name: 'Chapter title' });
  await expect(field).toBeFocused();
  await page.keyboard.type(title);
  await expect(field).toHaveValue(title);
  await words(page).fill(text);
}

test('write, organize and reopen a book', async ({ page, signInAs }) => {
  await signInAs('author');
  const modules = new ModulesPage(page);
  await modules.open(COURSES.divided);
  await modules.courses.startItem(DIVIDED.basics, 'Page');
  await writer(page).getByRole('textbox', { name: 'Title', exact: true }).fill(name);
  await chapter(page, 'Make a book', 'Leaves', 'Look at the shape of the leaves.');
  await chapter(page, 'Add chapter', 'Bark', 'Follow the ridges with your fingers.');
  await chapter(page, 'Add subchapter', 'Patterns', 'Find a pattern in the bark.');
  await button(page, '2 Bark').click();
  const up = button(page, 'Move up');
  await up.focus();
  await page.keyboard.press('Enter');
  await expect(button(page, '1 Bark')).toBeFocused();
  await expect(button(page, '1.1 Patterns')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoA11yViolations(page);
  await chapter(page, 'Add chapter', 'Notes', 'Discard these notes.');
  await button(page, 'Delete chapter').click();
  const prompt = page.getByRole('alertdialog', { name: 'Delete chapter?' });
  await expect(prompt).toContainText('2 Notes');
  await prompt.getByRole('button', { name: 'Delete', exact: true }).click();
  await button(page, 'Done').click();
  await expect(modules.itemMenu(name)).toBeVisible();
  await page.reload();
  await modules.choose(modules.itemMenu(name), 'Change');
  await expect(words(page)).toHaveText('Follow the ridges with your fingers.');
  await expect(button(page, '2 Notes')).toHaveCount(0);
  await button(page, '1.1 Patterns').click();
  await expect(words(page)).toHaveText('Find a pattern in the bark.');
  await button(page, '2 Leaves').click();
  await expect(words(page)).toHaveText('Look at the shape of the leaves.');
});
