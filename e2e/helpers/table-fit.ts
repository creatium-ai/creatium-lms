import type { Locator } from '@playwright/test';

/** How far a table is wider than the box it scrolls in, so 0 when no column is cut off. */
export const cutOff = (table: Locator): Promise<number> =>
  table.evaluate((all) => {
    const box = all.parentElement;
    return box ? box.scrollWidth - box.clientWidth : Number.NaN;
  });
