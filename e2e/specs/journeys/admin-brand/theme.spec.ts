import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { pickFile } from '../../../helpers/files';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

const LOGO = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50" width="200" height="50">' +
    '<rect width="200" height="50" rx="8" fill="#ffffff"/></svg>',
);

async function setColor(page: Page, value: string): Promise<void> {
  await page.getByRole('button', { name: /^Your own color/ }).click();
  await page.getByRole('dialog').getByRole('textbox').first().fill(value);
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** What an admin's own link is drawn in, which follows the main color. */
async function linkColor(page: Page): Promise<string> {
  await page.goto('/admin');
  const link = page.getByRole('link', { name: /^See all/ }).first();
  return link.evaluate((element) => getComputedStyle(element).color);
}

test('a color is picked with the keyboard, and Escape keeps the old one', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell('/admin/brand');
  const own = page.getByRole('button', { name: /^Your own color/ });
  await own.click();
  const card = page.getByRole('dialog', { name: 'Your own color' });
  await expectNoA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await card.getByRole('slider', { name: 'Hue' }).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(card.getByLabel('Color code')).not.toHaveValue('#10515A');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(own).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Teal' })).toBeChecked();

  await own.click();
  await card.getByLabel('Color code').fill('# ffe 600');
  await expect(card.getByText('Made a little darker so text is easy to read.')).toBeVisible();
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Your own color, #FFE600' })).toBeVisible();
});

const BRANDS = [
  { name: 'a dark color', main: '#7A1F2B' },
  { name: 'a color too pale to read', main: '#FFE600' },
];
for (const { name, main } of BRANDS) {
  test(`${name} recolors the admin, and every page still reads well`, async ({
    page,
    signInAs,
  }) => {
    await signInAs('it-admin');
    const before = await linkColor(page);
    await new AdminShellPage(page).openShell('/admin/brand');
    await setColor(page, main);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. People see it')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
    expect(await linkColor(page)).not.toBe(before);
    for (const path of ['/admin', '/admin/people', '/admin/courses', '/admin/analytics']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoA11yViolations(page);
    }
  });
}

test('a logo and a color reach the learner screens', async ({ page, signInAs }) => {
  const icon = page.locator('head link[rel="icon"]');
  const defaultIcon = '/maker-icon.svg';
  await page.goto('/admin');
  await expect(icon).toHaveAttribute('href', defaultIcon);
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell('/admin/brand');
  await expect(icon).toHaveAttribute('href', defaultIcon);

  await test.step('are chosen', async () => {
    const file = { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: LOGO };
    const input = page.locator('input[type=file][aria-label="Change Your logo"]');
    await pickFile(input, file, page.getByRole('button', { name: 'Reset: use the original logo' }));
    await setColor(page, '#7A1F2B');
    await expectNoA11yViolations(page);
  });

  await test.step('are published and seen by learners', async () => {
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. People see it')).toBeVisible();
    await expect(icon).toHaveAttribute('href', /^data:image\/png;base64,/);
    await page.goto('/courses');
    await expect(icon).toHaveAttribute('href', /^data:image\/png;base64,/);
    const logo = page.locator('header img').first();
    await expect(logo).toHaveAttribute('src', /\/learner-api\/me\/logo\?v=/);
    const main = await page
      .locator('[data-menu]')
      .first()
      .evaluate((shell) => getComputedStyle(shell).getPropertyValue('--teal'));
    expect(main.trim()).toBe('#7A1F2B');
    await expectNoA11yViolations(page);
  });

  await test.step('removing the logo restores the default for both views', async () => {
    await new AdminShellPage(page).openShell('/admin/brand');
    await page.getByRole('button', { name: 'Reset: use the original logo' }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. People see it')).toBeVisible();
    await expect(icon).toHaveAttribute('href', defaultIcon);
    await page.goto('/courses');
    await expect(icon).toHaveAttribute('href', defaultIcon);
  });
});
