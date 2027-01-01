import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/learner';

/** True once the letters are in their own font, and every picture in sight is drawn. */
const isDrawn = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const inSight = [...document.images].filter((image) => {
      const { top, bottom, left, right, width } = image.getBoundingClientRect();
      const isBeside = right <= 0 || left >= window.innerWidth;
      return width > 0 && !isBeside && bottom > 0 && top < window.innerHeight;
    });
    return document.fonts.status === 'loaded' && inSight.every((image) => image.complete);
  });

/** Takes `pics/<name>-<desktop or phone>.png`, with `about` in the middle of the window if given. */
export async function takePicture(page: Page, name: string, about?: Locator): Promise<void> {
  await about?.evaluate((part) => part.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(() => isDrawn(page)).toBe(true);
  const path = `pics/${name}-${test.info().project.name}.png`;
  await page.screenshot({ path, animations: 'disabled' });
}
