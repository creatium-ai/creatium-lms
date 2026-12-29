import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { logoPreview, pickLogo } from '../../../helpers/brand';
import { noMockApi } from '../../../helpers/mock-api';
import { expectSound } from '../../../helpers/sound';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

const FIRST = { width: 640, height: 200, color: '#1447C8' };
const SECOND = { width: 200, height: 200, color: '#7A1F2B' };
const WAITS = '1 change is not live yet: Logo';

/** How wide the logo on the page is for its height, which tells the two apart. */
const shapeOf = (page: Page) =>
  logoPreview(page).evaluate((logo: HTMLImageElement) => logo.naturalWidth / logo.naturalHeight);

/** Holds the next answer to Publish until it is let go. */
async function holdPublish(page: Page): Promise<() => void> {
  let letGo = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  await page.route('**/admin/brand', async (route) => {
    if (route.request().method() === 'POST') {
      await held;
    }
    await route.continue();
  });
  return letGo;
}

test('a logo chosen while another is published stays, and is the next to go live', async ({
  page,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  await pickLogo(page, FIRST);
  await expect.poll(() => shapeOf(page)).toBeCloseTo(3.2);
  const letGo = await holdPublish(page);
  await brand.publish.click();
  const busy = page.getByRole('button', { name: 'Publishing' });
  await expect(busy).toBeVisible();
  await pickLogo(page, SECOND);
  await expect.poll(() => shapeOf(page)).toBeCloseTo(1);
  await expect(brand.state).toHaveText(WAITS);

  letGo();
  await expect(brand.publish).toBeEnabled();
  await expect(brand.state).toHaveText(WAITS);
  await expect(brand.bar.getByText('Not live yet', { exact: true })).toBeVisible();
  expect(await shapeOf(page), 'the second is still shown').toBeCloseTo(1);
  await expectSound(page);

  await brand.publish.click();
  await expect(brand.said('Published. People see it')).toBeFocused();
  // Let the published image finish loading before navigation cancels its request.
  await expect(logoPreview(page)).toHaveAttribute('src', /learner-api\/me\/logo/);
  await logoPreview(page).evaluate((image: HTMLImageElement) => image.decode());
  await page.reload();
  await expect.poll(() => shapeOf(page), 'the second is live').toBeCloseTo(1);
});
