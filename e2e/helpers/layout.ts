import { expect, type Page } from '@playwright/test';

/** Fails when the document is wider than the viewport, i.e. the page scrolls sideways. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, 'document width vs viewport width').toBeLessThanOrEqual(clientWidth);
}

/** Fails when the whole page does not fit the viewport's height. */
export async function expectNoVerticalScroll(page: Page): Promise<void> {
  const { scrollHeight, clientHeight } = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));
  expect(scrollHeight, 'document height vs viewport height').toBeLessThanOrEqual(clientHeight);
}
