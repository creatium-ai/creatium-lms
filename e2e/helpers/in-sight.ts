import { expect, type Locator, type Page } from '@playwright/test';

/** Wholly in the window, and on a phone wholly above the menu bar, without scrolling by hand. */
export async function expectInSight(page: Page, message: Locator): Promise<void> {
  // Not quite 1: a box that ends on a part of a pixel counts as that much short.
  await expect(message).toBeInViewport({ ratio: 0.99 });
  const bar = page.locator('[data-phone-tabs]');
  if (!(await bar.isVisible())) {
    return;
  }
  const overBar = async (): Promise<number> => {
    const [box, menu] = await Promise.all([message.boundingBox(), bar.boundingBox()]);
    return box && menu ? box.y + box.height - menu.y : Number.POSITIVE_INFINITY;
  };
  await expect.poll(overBar).toBeLessThanOrEqual(0);
}
