import { expect, type Locator, type Page } from '@playwright/test';

/** Wholly in the window, and on a phone wholly between its two bars, without scrolling by hand. */
export async function expectInSight(page: Page, message: Locator): Promise<void> {
  // Not quite 1: a box that ends on a part of a pixel counts as that much short.
  await expect(message).toBeInViewport({ ratio: 0.99 });
  const [top, bottom] = [
    page.locator('header[data-layout="phone"]'),
    page.locator('[data-phone-tabs]'),
  ];
  /** How far a bar lies over the message: over its first line, or over its last. */
  const covered = async (): Promise<number> => {
    const box = await message.boundingBox();
    const above = (await top.isVisible()) ? await top.boundingBox() : null;
    const below = (await bottom.isVisible()) ? await bottom.boundingBox() : null;
    if (box === null) {
      return Number.POSITIVE_INFINITY;
    }
    return Math.max(
      above ? above.y + above.height - box.y : 0,
      below ? box.y + box.height - below.y : 0,
    );
  };
  await expect.poll(covered).toBeLessThanOrEqual(0);
}
