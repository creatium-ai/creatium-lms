import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { expectNoHorizontalOverflow } from './layout';
import { EDGE_SIZES, SIZES } from './sizes';

export interface Size {
  name: string;
  width: number;
  height: number;
  shell: 'phone' | 'rail';
}

/**
 * Waits until the admin frame has followed the window. It keeps the server's layout for a moment
 * after it has mounted, and the rail beside a page of 320 px leaves no room for the page.
 */
async function expectFrame(page: Page, shell: Size['shell']): Promise<void> {
  const frame = page.locator('[data-layout][data-topbar]');
  if ((await frame.count()) > 0) {
    await expect(frame).toHaveAttribute('data-layout', shell);
  }
}

/** Runs `check` at one size, on the page as it stands. */
export async function atSize(page: Page, size: Size, check: () => Promise<void>): Promise<void> {
  const { name, width, height, shell } = size;
  await test.step(`${name}, ${width} x ${height}`, async () => {
    await page.setViewportSize({ width, height });
    await expectFrame(page, shell);
    await check();
    await expectNoHorizontalOverflow(page);
    await expectNoA11yViolations(page);
  });
}

/** Runs `check` at every size, on the page as it stands. */
export async function atEverySize(page: Page, check: () => Promise<void>): Promise<void> {
  for (const size of [...EDGE_SIZES, ...SIZES]) {
    await atSize(page, size, check);
  }
}
