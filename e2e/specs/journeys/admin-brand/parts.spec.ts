import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { setColor } from '../../../helpers/brand';
import { atEverySize } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { fillOf } from '../../../helpers/pixels';
import { expectTouchTarget } from '../../../helpers/targets';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

const PICTURES = [
  { name: 'Learner home', place: 'Behind the learner’s Home' },
  { name: 'Admin home', place: 'On your own Home' },
];
/** Below this a picture is a row, with its name beside it. */
const PHONE = 600;

const sampleOf = (page: Page) =>
  page.getByRole('img', { name: 'A button and a link in this color' });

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

test('the parts of the page say what they are and where they are seen, at every size', async ({
  page,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Learner theme',
    'Logo and color',
    'Pictures',
  ]);
  await atEverySize(page, async () => {
    for (const color of ['Teal', 'Gold', 'Black', 'Your own']) {
      await expect(page.getByText(color, { exact: true })).toBeVisible();
    }
    const isPhone = (page.viewportSize()?.width ?? 0) < PHONE;
    for (const { name, place } of PICTURES) {
      await expect(page.getByText(place)).toBeVisible();
      expect(await isNameBelow(page, name), `${name} is a tile`).toBe(!isPhone);
      await expectTouchTarget(page.getByRole('button', { name: `Change ${name}` }), name);
    }
  });
});

test('a color can be taken by its name, and a sample shows it at once', async ({
  page,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  const button = sampleOf(page).getByText('Button');
  const before = await fillOf(button);
  await page.getByText('Black', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Black' })).toBeChecked();
  expect(await fillOf(button)).not.toEqual(before);
  await setColor(page, '#7A1F2B');
  await expect(button).toHaveCSS('background-color', 'rgb(122, 31, 43)');

  const real = page.getByRole('button', { name: 'Publish', exact: true });
  const corner = await real.evaluate((one) => getComputedStyle(one).borderRadius);
  await expect(button, 'the corners of a real button').toHaveCSS('border-radius', corner);

  await page.emulateMedia({ forcedColors: 'active' });
  await expect(button, 'also with forced colors').toHaveCSS('background-color', 'rgb(122, 31, 43)');
});
