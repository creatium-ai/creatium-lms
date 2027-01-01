import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures/test';
import { untilStill } from '../../../helpers/a11y';

const LARGE = [
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'wide', width: 1920, height: 1080 },
] as const;

const isDrawn = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const inSight = [...document.images].filter((image) => {
      const { top, bottom, width } = image.getBoundingClientRect();
      return width > 0 && bottom > 0 && top < window.innerHeight;
    });
    return document.fonts.status === 'loaded' && inSight.every((image) => image.complete);
  });

async function save(page: Page, name: string): Promise<void> {
  await untilStill(page);
  await expect.poll(() => isDrawn(page)).toBe(true);
  await page.screenshot({ path: `pics/${name}.png`, animations: 'disabled' });
}

/** The page as it stands: on the phone of its own project, or on a laptop and a wide screen. */
export async function takePicture(page: Page, name: string): Promise<void> {
  if (test.info().project.name === 'phone') {
    await save(page, `${name}-phone`);
    return;
  }
  for (const { name: size, width, height } of LARGE) {
    await page.setViewportSize({ width, height });
    await save(page, `${name}-${size}`);
  }
}
