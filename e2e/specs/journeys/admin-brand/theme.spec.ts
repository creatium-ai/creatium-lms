import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { expectNoA11yViolations } from '../../../helpers/a11y';
import { setColor } from '../../../helpers/brand';
import { pickFile } from '../../../helpers/files';
import { expectNoHorizontalOverflow } from '../../../helpers/layout';
import { noMockApi } from '../../../helpers/mock-api';
import { AdminShellPage } from '../../../pages/admin-shell-page';

test.skip(noMockApi, 'signs in through the mock API');

const LOGO = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50" width="200" height="50">' +
    '<rect width="200" height="50" rx="8" fill="#ffffff"/></svg>',
);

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
  const own = page.getByRole('button', { name: /^Main/ });
  await own.click();
  const card = page.getByRole('dialog', { name: 'Colors' });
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
  await expect(card.getByText('Shown a little darker so words stay readable.')).toBeVisible();
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Main color, #FFE600' })).toBeVisible();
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
    const input = page.locator('input[type=file][aria-label="Change Logo"]');
    await pickFile(input, file, page.locator('[data-kind="logo"] img[src^="data:"]'));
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
    await page.getByRole('button', { name: 'Change Logo' }).click();
    await page.getByRole('button', { name: 'Reset: use the original logo' }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. People see it')).toBeVisible();
    await expect(icon).toHaveAttribute('href', defaultIcon);
    await page.goto('/courses');
    await expect(icon).toHaveAttribute('href', defaultIcon);
  });
});

test('the custom picker traps focus, speaks both sliders and cancels the whole pair on outside press', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell('/admin/brand');
  const own = page.getByRole('button', { name: 'Your own colors' });
  await own.click();
  const dialog = page.getByRole('dialog', { name: 'Colors' });
  await expect(dialog.getByText('From your website')).toHaveCount(0);
  const shade = dialog.getByRole('slider', { name: 'Shade and brightness' });
  await shade.focus();
  await page.keyboard.press('ArrowUp');
  await expect(shade).not.toHaveAttribute('aria-valuetext', '#10515A');
  await dialog.getByRole('button', { name: 'Second' }).click();
  const hue = dialog.getByRole('slider', { name: 'Hue' });
  await hue.focus();
  const before = await hue.getAttribute('aria-valuetext');
  expect(before).toMatch(/degrees/);
  await page.keyboard.press('ArrowLeft');
  await expect(hue).not.toHaveAttribute('aria-valuetext', before!);
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  }
  await page.mouse.click(5, 5);
  await expect(own).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Teal and gold' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();
});

test('the sheet fits a 320px phone with a short visible viewport and validates codes', async ({
  page,
  signInAs,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await signInAs('it-admin');
  await new AdminShellPage(page).openShell('/admin/brand');
  const own = page.getByRole('button', { name: 'Your own colors' });
  await own.click();
  const dialog = page.getByRole('dialog');
  const box = await dialog.boundingBox();
  expect(box!.y + box!.height).toBeCloseTo(600);
  const code = dialog.getByLabel('Color code');
  await code.fill('bad-code');
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, 'height', { value: 270, configurable: true });
    viewport.dispatchEvent(new Event('resize'));
  });
  await expect
    .poll(async () => {
      const rect = await code.boundingBox();
      return rect!.y + rect!.height;
    })
    .toBeLessThanOrEqual(270);
  await code.press('Enter');
  await expect(dialog.getByText('Use a code like #1A2B3C.')).toBeVisible();
  await code.fill('369');
  await dialog.getByRole('button', { name: 'Second' }).click();
  await code.fill('#f49053');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(own).toBeFocused();
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Main color, #336699' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Second color, #F49053' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
