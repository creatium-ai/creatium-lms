import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { pickFile } from '../../../helpers/files';
import { publishBrand, setColor } from '../../../helpers/brand';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

const PICTURES = ['Tab icon', 'Learner home', 'Admin home'];
/** Does the name stand under the picture, or beside it? */
const isNameBelow = (page: Page, name: string) =>
  page
    .getByRole('main')
    .getByText(name, { exact: true })
    .evaluate((words) => {
      const picture = words.closest('[data-over]')?.querySelector('img');
      return (
        words.getBoundingClientRect().top >= (picture?.getBoundingClientRect().bottom ?? Infinity)
      );
    });

test('six cards, named color dots and picture rows fit at every size', async ({
  page,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Start from your website',
    'Logo',
    'Color',
    'Font',
    'Learner theme',
    'Pictures',
  ]);
  await atEverySize(page, async () => {
    for (const color of ['Teal', 'Gold', 'Black']) {
      const control = page.getByRole('radio', { name: color });
      await expect(control).toBeVisible();
      await expectTouchTarget(control.locator('..'), color);
    }
    await expectTouchTarget(page.getByRole('button', { name: 'Your own color' }), 'Your own color');
    for (const name of PICTURES) {
      expect(await isNameBelow(page, name), name + ' is a row').toBe(false);
      await expectTouchTarget(page.getByRole('button', { name: `Change ${name}` }), name);
    }
  });
});

test('a color can be taken by its name, including in forced colors', async ({ page, signInAs }) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  const black = page.getByRole('radio', { name: 'Black' });
  await black.check();
  await expect(black).toBeChecked();
  await expect(brand.publish).toBeEnabled();
  await expect(page.getByRole('img', { name: 'A button and a link in this color' })).toHaveCount(0);
  await setColor(page, '#7A1F2B');
  const dot = page.getByRole('button', { name: 'Your own color, #7A1F2B' }).locator('i');
  await expect(dot).toHaveCSS('background-color', 'rgb(122, 31, 43)');
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(dot).toHaveCSS('background-color', 'rgb(122, 31, 43)');
});

test('a tab icon stays in the draft until published, then follows the company', async ({
  page,
  signInAs,
}) => {
  await signInAs('it-admin');
  const brand = new BrandPage(page);
  await brand.open();
  const card = page.getByRole('region', { name: 'Logo', exact: true });
  const thumb = card.locator('[data-kind="icon"] img');
  const tab = page.locator('link[rel="icon"]');
  const initial = await tab.getAttribute('href');
  await expect(thumb).toHaveCSS('width', '32px');
  await expect(thumb).toHaveCSS('height', '32px');
  await pickFile(
    card.locator('input[aria-label="Change Tab icon"]'),
    {
      name: 'icon.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="250"><rect width="500" height="250" fill="blue"/></svg>',
      ),
    },
    card.locator('[data-kind="icon"] img[src^="data:"]'),
  );
  await expect(brand.state).toHaveText('1 change is not live yet: Tab icon');
  await expect(tab).toHaveAttribute('href', initial!);
  expect(
    await thumb.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const alpha = (y: number) => context.getImageData(128, y, 1, 1).data[3];
      return [image.naturalWidth, image.naturalHeight, alpha(0), alpha(128), alpha(255)];
    }),
  ).toEqual([256, 256, 0, 255, 0]);
  await publishBrand(page);
  await page.reload();
  await expect(tab).toHaveAttribute('href', /^\/learner-api\/me\/icon\?v=/);
  const saved = await tab.getAttribute('href');
  await expect(thumb).toHaveAttribute('src', saved!);
  await signInAs('learner');
  await page.goto('/courses');
  await expect(tab).toHaveAttribute('href', saved!);
});
