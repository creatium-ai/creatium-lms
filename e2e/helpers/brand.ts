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

/** On the Brand page: picks a logo, which is not published yet. */
export async function pickLogo(page: Page, shape: LogoShape): Promise<void> {
  await pickFile(
    page.locator('input[type=file][aria-label="Change Your logo"]'),
    { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: drawn(shape) },
    page.getByRole('button', { name: 'Reset: use the original logo' }),
  );
}

export async function setColor(page: Page, value: string): Promise<void> {
  await page.getByRole('button', { name: /^Your own color/ }).click();
  const picker = page.getByRole('dialog', { name: 'Your own color' });
  // On phones the sheet grows into place. Done can move between pointer down and up.
  await expect(picker).toHaveCSS('transform', 'none');
  await picker.getByRole('textbox', { name: 'Color code' }).fill(value);
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

export async function publishBrand(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published. People see it')).toBeVisible();
}
