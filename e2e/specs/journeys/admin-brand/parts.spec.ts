import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { setColor } from '../../../helpers/brand';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { expectTouchTarget } from '../../../helpers/targets';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

const PICTURES = ['Learner home', 'Admin home'];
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
    'Learner theme',
    'Logo',
    'Color',
    'Font',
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
