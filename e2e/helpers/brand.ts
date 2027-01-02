import { expect, type Page } from '@playwright/test';
import { pickFile } from './files';

export interface LogoShape {
  width: number;
  height: number;
  color: string;
  /** The color of its words, where they differ from the mark's. */
  words?: string;
}

/** A logo with nothing behind it, as most companies have one. */
const drawn = ({ width, height, color, words = color }: LogoShape): Buffer =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" ` +
      `height="${height}"><circle cx="${height / 2}" cy="${height / 2}" r="${Math.min(width, height) * 0.45}" ` +
      `fill="${color}"/><rect x="${height}" y="${height * 0.3}" width="${Math.max(0, width - height)}" ` +
      `height="${height * 0.4}" fill="${words}"/></svg>`,
  );

// A previous copy of the page can still be hidden during navigation.
const logoSection = (page: Page) =>
  page.getByRole('region', { name: 'Brand settings', exact: true });

export const logoPreview = (page: Page) => logoSection(page).locator('[data-kind="logo"] img');

/**
 * On the Brand page: picks a logo, which is not published yet. It is there once the row shows
 * another picture than before: the way to reset it is there for the logo before it, too.
 */
export async function pickLogo(page: Page, shape: LogoShape): Promise<void> {
  const section = logoSection(page);
  await expect(section).toBeVisible();
  const logo = logoPreview(page);
  const before = (await logo.count()) > 0 ? await logo.getAttribute('src') : null;
  await pickFile(
    section.locator('input[type=file][aria-label="Change Logo"]'),
    { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: drawn(shape) },
    section.locator(`[data-kind="logo"] img:not([src="${before}"])`),
  );
}

/** On the Brand page: picks a tab icon, which waits to be published. */
export async function pickIcon(page: Page): Promise<void> {
  const icon = drawn({ width: 64, height: 64, color: '#1447C8' });
  await pickFile(
    page.locator('input[type=file][aria-label="Change Tab icon"]'),
    { name: 'icon.svg', mimeType: 'image/svg+xml', buffer: icon },
    page.locator('[data-kind="icon"] img[src^="data:"]'),
  );
}

export async function setColor(
  page: Page,
  value: string,
  field: 'Main' | 'Second' = 'Main',
): Promise<void> {
  await page.getByRole('button', { name: new RegExp('^' + field + ' color,') }).click();
  const picker = page.getByRole('dialog', { name: 'Colors' });
  // On phones the sheet grows into place. Done can move between pointer down and up.
  await expect(picker).toHaveCSS('transform', 'none');
  await picker.getByRole('textbox', { name: 'Color code' }).fill(value);
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Colors and the theme save themselves. The last one changed says when it is saved. */
export async function expectSaved(page: Page, what: 'colors' | 'theme'): Promise<void> {
  await expect(page.getByRole('button', { name: `Undo ${what}`, exact: true })).toBeVisible();
}

/** For the logo, the pictures and what a website suggested. */
export async function publishBrand(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published. People see it')).toBeVisible();
}
