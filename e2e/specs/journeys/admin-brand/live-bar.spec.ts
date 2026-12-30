import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { setColor } from '../../../helpers/brand';
import { atSize, type Size } from '../../../helpers/every-size';
import { noMockApi } from '../../../helpers/mock-api';
import { EDGE_SIZES, SIZES } from '../../../helpers/sizes';
import { expectSound } from '../../../helpers/sound';
import { BrandPage } from '../../../pages/brand-page';

test.skip(noMockApi, 'signs in through the mock API');

const ONE = '1 change is not live yet: Learner theme';
/** A small phone, and a window of 1280 × 720 at 200% zoom. */
const TIGHT: readonly Size[] = [
  { name: 'small phone', width: 360, height: 640, shell: 'phone' },
  { name: '200% zoom', width: 640, height: 360, shell: 'phone' },
];

async function boxOf(part: Locator): Promise<{ top: number; bottom: number }> {
  const box = await part.boundingBox();
  expect(box, 'it is drawn').not.toBeNull();
  return { top: box?.y ?? 0, bottom: (box?.y ?? 0) + (box?.height ?? 0) };
}

/** Is any of the focused control under the bar? */
const isUnderBar = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-live-state]');
    const focused = document.activeElement;
    if (!bar || !focused || bar.contains(focused) || !focused.closest('main')) {
      return false;
    }
    const [over, box] = [bar.getBoundingClientRect(), focused.getBoundingClientRect()];
    return box.top < over.bottom - 1 && box.bottom > over.top;
  });

async function expectCalmBar(brand: BrandPage, page: Page): Promise<void> {
  await brand.scrollTo('top');
  const waiting = brand.bar.getByText('Not live yet', { exact: true });
  await expect(waiting).toHaveCount(0);
  const before = await brand.cardTops();
  await brand.look('Room').check({ force: true });
  await expect(brand.state).toHaveText(ONE);
  await expect(waiting).toBeVisible();
  const note = await waiting.boundingBox();
  const heading = await brand.title.boundingBox();
  const undo = await brand.undo.boundingBox();
  if (page.viewportSize()!.width <= 700) {
    expect(note!.x).toBeCloseTo(heading!.x);
    expect(note!.y).toBeGreaterThanOrEqual(heading!.y + heading!.height);
  } else {
    expect(note!.x + note!.width).toBeLessThanOrEqual(undo!.x);
  }
  expect(await brand.cardTops(), 'nothing jumps as Undo appears').toEqual(before);
  await brand.scrollTo('top');
  const title = await boxOf(brand.title);
  const publish = await boxOf(brand.publish);
  expect(title.top).toBeLessThan(publish.bottom);
  expect(title.bottom).toBeGreaterThan(publish.top);
  const website = await boxOf(page.getByRole('form', { name: 'Start from your website' }));
  expect(website.top).toBeGreaterThan(publish.bottom);
  expect(before[0]).toBeGreaterThan(website.bottom);
  await brand.scrollTo('foot');
  await expect(brand.undo).toBeInViewport({ ratio: 1 });
  await expect(brand.publish).toBeInViewport({ ratio: 1 });
  await expectSound(page);
  await brand.undo.click();
  await expect(brand.said('Undone.')).toBeFocused();
  await expect(brand.look('Paper')).toBeChecked();
  await expect(brand.publish).toBeDisabled();
  await expect(brand.undo).toHaveCount(0);
  const after = await brand.cardTops();
  expect(after.map((top) => top - after[0])).toEqual(before.map((top) => top - before[0]));
}

// One test for each size: all of them together take longer than a slow machine gives one test.
for (const size of [...EDGE_SIZES, ...SIZES, ...TIGHT]) {
  test(`the header stays in place as Undo appears, at ${size.width} x ${size.height}`, async ({
    page,
    signInAs,
  }) => {
    const brand = new BrandPage(page);
    await signInAs('it-admin');
    await brand.open();
    await atSize(page, size, () => expectCalmBar(brand, page));
  });
}

for (const size of [EDGE_SIZES[0], ...TIGHT, { width: 1280, height: 720 }]) {
  test(`no control is under the bar when the keyboard gets to it, at ${size.width}`, async ({
    page,
    signInAs,
  }) => {
    const brand = new BrandPage(page);
    await page.setViewportSize(size);
    await signInAs('it-admin');
    await brand.open();
    await brand.look('Room').check({ force: true });
    await expect(brand.publish).toBeVisible();
    for (const key of ['Tab', 'Shift+Tab']) {
      await brand.scrollTo(key === 'Tab' ? 'top' : 'foot');
      for (let step = 0; step < 14; step += 1) {
        await page.keyboard.press(key);
        expect(await isUnderBar(page), `${key} ${step}`).toBe(false);
      }
    }
  });

  test(`the color window lies over the bar, at ${size.width}`, async ({ page, signInAs }) => {
    const brand = new BrandPage(page);
    await page.setViewportSize(size);
    await signInAs('it-admin');
    await brand.open();
    await brand.look('Room').check({ force: true });
    // Each press lands on the window itself, not on the bar.
    await setColor(page, '#7A1F2B');
    await expect(brand.state).toHaveText('2 changes are not live yet: Learner theme, Color');
    await expect(brand.bar.getByText('Not live yet', { exact: true })).toBeVisible();
    await expectSound(page);
  });
}

test('what is not published is not live, and is gone after a reload', async ({
  page,
  signInAs,
}) => {
  const brand = new BrandPage(page);
  await signInAs('it-admin');
  await brand.open();
  await expect(brand.state).toHaveText('');
  await expect(brand.publish).toBeDisabled();
  await expect(brand.undo).toHaveCount(0);
  await brand.look('Room').check({ force: true });
  await expect(brand.state).toHaveText(ONE);
  await expect(brand.publish).toBeEnabled();
  await page.reload();
  await expect(brand.look('Paper')).toBeChecked();

  await brand.look('Room').check({ force: true });
  await brand.publish.click();
  await expect(brand.said('Published. People see it')).toBeFocused();
  await page.reload();
  await expect(brand.look('Room')).toBeChecked();
  await expect(brand.state).toHaveText('');
  await expect(brand.publish).toBeDisabled();
});
