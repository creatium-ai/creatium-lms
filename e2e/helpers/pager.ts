import { expect, type Locator } from '@playwright/test';

/** Narrower than any phone the foot is drawn for; there it may take a second line. */
const TWO_LINES_BELOW = 360;

/** The range, the size, the page and the arrows of a list's foot stand on one line. */
export async function expectPagerOnOneLine(pages: Locator): Promise<void> {
  if ((pages.page().viewportSize()?.width ?? 0) < TWO_LINES_BELOW) {
    return;
  }
  const middles = await pages.evaluate((nav) => {
    const parts = [...nav.querySelectorAll('[data-pager-range], [aria-live], button')];
    return parts.map((part) => {
      const { top, height } = part.getBoundingClientRect();
      return Math.round(top + height / 2);
    });
  });
  expect(Math.max(...middles) - Math.min(...middles), 'one line').toBeLessThanOrEqual(2);
}
