import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { pickFile } from '../../../helpers/files';
import { expectSaved, publishBrand, setColor } from '../../../helpers/brand';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

const PICTURES = [
  ['Tab icon', 'Change Tab icon'],
  ['Background', 'Change standard background picture'],
  ['Admin home', 'Change admin home picture'],
] as const;
/** Does the name stand under the picture, or beside it? */
const isNameBelow = (page: Page, name: string) =>
  page
    .getByRole('main')
    .getByText(name, { exact: true })
    .evaluate((words) => {
      const picture = words.closest('[data-over]')?.querySelector('img, i[data-kind]');
      return (
        words.getBoundingClientRect().top >= (picture?.getBoundingClientRect().bottom ?? Infinity)
      );
    });

test('one settings card, named palettes and thumbnails fit at every size', async ({
  page,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Learner theme',
    'Learner pages',
    'Pictures',
  ]);
  await atEverySize(page, async () => {
    for (const color of [
      'Teal and gold',
      'Navy and orange',
      'Plum and coral',
      'Green and mustard',
      'Slate and blue',
    ]) {
      const control = page.getByRole('radio', { name: color });
      await expect(control).toBeVisible();
      await expectTouchTarget(control.locator('..'), color);
    }
    for (const name of ['Main', 'Second']) {
      await expectTouchTarget(
        page.getByRole('button', { name: new RegExp('^' + name + ' color,') }),
        name,
      );
    }
    await expectTouchTarget(page.getByRole('button', { name: 'Your own colors' }), 'Custom colors');
    const pencil = page
      .getByRole('button', { name: 'Change sign-in page picture' })
      .locator('span svg');
    if (page.viewportSize()!.width <= 700) {
      await expect(pencil).toBeHidden();
    } else {
      await expect(pencil).toBeVisible();
    }
    for (const [name, label] of PICTURES) {
      expect(await isNameBelow(page, name), name + ' caption').toBe(name !== 'Tab icon');
      await expectTouchTarget(page.getByRole('button', { name: label }), name);
    }
  });
});

test('a color can be taken by its name, including in forced colors', async ({ page, signInAs }) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  const navy = page.getByRole('radio', { name: 'Navy and orange' });
  const tip = navy.locator('..').getByText('Navy and orange');
  await expect(tip).toBeHidden();
  await navy.hover();
  await expect(tip).toBeVisible();
  await page.mouse.move(0, 0);
  await navy.focus();
  await expect(tip).toBeVisible();
  await navy.check();
  await expect(navy).toBeChecked();
  await expectSaved(page, 'colors');
  await expect(brand.publish).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'A button and a link in this color' })).toHaveCount(0);
  await setColor(page, '#7A1F2B');
  const dot = page.getByRole('button', { name: 'Main color, #7A1F2B' }).locator('i');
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
  const card = page.getByRole('region', { name: 'Brand settings', exact: true });
  const thumb = card.locator('[data-kind="icon"] img');
  const tab = page.locator('link[rel="icon"]');
  const initial = await tab.getAttribute('href');
  await expect(thumb).toHaveCSS('width', '24px');
  await expect(thumb).toHaveCSS('height', '24px');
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

test('keyboard palettes and a custom Second are saved at 320px and 200% zoom', async ({
  page,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  const colors = page.getByRole('radiogroup', { name: 'Colors' });
  const radios = colors.getByRole('radio');
  await expect(radios).toHaveCount(5);
  for (const [width, height] of [
    [320, 640],
    [640, 360],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    for (const radio of await radios.all()) {
      const box = await radio.boundingBox();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    }
    await radios.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(radios.nth(1)).toBeFocused();
    await expect(radios.nth(1)).toBeChecked();
    await expect(colors.locator('input:focus-visible + i')).toHaveCSS('outline-style', 'dashed');
    await expect(page.getByRole('button', { name: 'Second color, #E07A3F' })).toBeVisible();
    await brand.undoSaved('colors').click();
    await expect(radios.first()).toBeChecked();
  }
  await radios.nth(1).check();
  await setColor(page, '#D9A73E', 'Second');
  await expect(page.getByRole('button', { name: 'Second color, #D8A63D' })).toBeFocused();
  await expect(colors.getByRole('radio', { checked: true })).toHaveCount(0);
  await expectSaved(page, 'colors');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Main color, #1F3A68' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Second color, #D8A63D' })).toBeVisible();
});
