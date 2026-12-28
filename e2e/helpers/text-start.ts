import type { Locator } from '@playwright/test';
import { expect } from '@playwright/test';

const startOf = (field: Locator): Promise<number> =>
  field.evaluate((el) =>
    Math.round(el.getBoundingClientRect().x + parseFloat(getComputedStyle(el).paddingLeft)),
  );

/** Fields under each other: what is typed or chosen in them starts on one line. */
export async function expectOneTextStart(...fields: Locator[]): Promise<void> {
  for (const field of fields) {
    await expect(field).toBeVisible();
  }
  const starts = await Promise.all(fields.map(startOf));
  expect(new Set(starts).size, starts.join(', ')).toBe(1);
}
