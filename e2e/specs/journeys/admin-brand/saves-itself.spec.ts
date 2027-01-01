import type { Page, Request } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';
import { expectSaved } from '../../../helpers/brand';
import { pickTheme } from '../../../helpers/learner-theme';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

const isSave = (request: Request): boolean =>
  request.method() === 'POST' && new URL(request.url()).pathname === '/admin/brand';
/** The admin pages are drawn in a color of the company. */
const recolored = (page: Page) => page.locator('[data-layout][data-company-look]');

test('a color shows on the whole page before it is saved, saves itself and is taken back', async ({
  page,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  const saves: Request[] = [];
  page.on('request', (request) => isSave(request) && saves.push(request));
  await signInAs('it-admin');
  await brand.open();
  await expect(recolored(page)).toHaveCount(0);

  await page.getByRole('button', { name: /^Main color,/ }).click();
  const picker = page.getByRole('dialog', { name: 'Colors' });
  await picker.getByRole('slider', { name: 'Hue' }).focus();
  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press('Shift+ArrowRight');
  }
  await expect(recolored(page)).toHaveCount(1);
  await picker.getByRole('button', { name: 'Done' }).click();
  await expectSaved(page, 'colors');
  await expect(brand.publish).toHaveCount(0);
  // A slow machine may pause once in between. It is never one for each step.
  expect(saves.length).toBeLessThanOrEqual(2);
  await expectSound(page);

  await page.reload();
  await expect(recolored(page)).toHaveCount(1);
  await page.getByRole('radio', { name: 'Plum and coral' }).check();
  await expectSaved(page, 'colors');
  await brand.undoSaved('colors').click();
  await expect(brand.said('Undone.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Plum and coral' })).not.toBeChecked();
});

test('a color that could not be saved stays, and is saved with Try again', async ({
  pageExpecting,
  signInAs,
}) => {
  const page = await pageExpecting([/ERR_FAILED/, /request failed: /]);
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  await page.route('**/admin/brand', (route) =>
    isSave(route.request()) ? route.abort() : route.continue(),
  );
  await page.getByRole('radio', { name: 'Navy and orange' }).check();
  await expect(page.getByText('No answer came back, so it may not be saved.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Navy and orange' })).toBeChecked();
  await expectSound(page);
  await page.getByRole('radio', { name: 'Navy and orange' }).hover();
  const name = await page.getByText('Navy and orange', { exact: true }).boundingBox();
  const button = await page.getByRole('button', { name: 'Try again' }).boundingBox();
  expect(name?.y, 'the name of the color leaves the button free').toBeGreaterThanOrEqual(
    (button?.y ?? Infinity) + (button?.height ?? 0),
  );
  await page.unroute('**/admin/brand');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expectSaved(page, 'colors');
});

test('a theme that someone else changed meanwhile is not saved over', async ({
  page,
  request,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  const token = await signInAs('it-admin');
  await brand.open();
  await pickTheme(request, token, 'atlas');
  await brand.look('Room').check({ force: true });
  await expect(page.getByText('Not saved. Someone else changed this.')).toBeVisible();
  await expect(brand.look('Room')).toBeChecked();
  await page.reload();
  await expect(brand.look('Atlas')).toBeChecked();
});
